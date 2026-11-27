const express = require('express');
const store = require('../db/store');
const ops = require('../db/operationsStore');
const { sanitizeText, escapeHtml } = require('../security/auth');
const { requireAuth, requireRole } = require('../middleware/authMiddleware');

const router = express.Router();
router.use(requireAuth);
router.use(requireRole('owner', 'accounts'));

/**
 * Computes full financial books: cash, bank, toCollect, toPay, GST register,
 * Event Profit Report, Trial Balance, P&L, and Balance Sheet (PRD 5.9, F11.14).
 */
async function buildAccountsSummary(tenantId) {
  const [events, bills, ledger, services, cookAssignments, staffBookings, groceryOrders, periodLocks] =
    await Promise.all([
      store.listEvents(tenantId),
      ops.listBills(tenantId),
      ops.listLedgerEntries(tenantId),
      ops.listEventServices(tenantId),
      ops.listCookAssignments(tenantId),
      ops.listStaffBookings(tenantId),
      ops.listGroceryOrders(tenantId),
      ops.listPeriodLocks(tenantId)
    ]);

  let cash = 0;
  let bank = 0;
  let totalReceipts = 0;
  let totalPayments = 0;
  let totalExpenses = 0;

  const thisMonth = new Date().toISOString().slice(0, 7);
  let receivedThisMonth = 0;

  for (const e of ledger) {
    const amt = Number(e.amount || 0);
    if (e.entry_type === 'receipt') {
      totalReceipts += amt;
      if ((e.entry_date || '').startsWith(thisMonth)) receivedThisMonth += amt;
      if (e.account_bucket === 'cash') cash += amt;
      else bank += amt;
    } else if (e.entry_type === 'payment') {
      totalPayments += amt;
      if (e.account_bucket === 'cash') cash -= amt;
      else bank -= amt;
    } else if (e.entry_type === 'expense') {
      totalExpenses += amt;
      if (e.account_bucket === 'cash') cash -= amt;
      else bank -= amt;
    } else if (e.entry_type === 'transfer') {
      if (e.account_bucket === 'cash' && e.to_bucket === 'bank') {
        cash -= amt;
        bank += amt;
      } else if (e.account_bucket === 'bank' && e.to_bucket === 'cash') {
        bank -= amt;
        cash += amt;
      }
    }
  }

  // Event-by-event Receivable, Revenue, Cost, Profit
  const fnToEvent = new Map();
  for (const ev of events) {
    for (const fn of ev.functions || []) fnToEvent.set(fn.id, ev.id);
  }

  const eventReports = events
    .filter((e) => e.status !== 'cancelled')
    .map((ev) => {
      const evBills = bills.filter((b) => b.event_id === ev.id && b.status === 'issued' && b.bill_type === 'tax_invoice');
      const evServices = services.filter((s) => s.event_id === ev.id);

      // Expected billed revenue: issued tax invoices OR estimated (billable plates = MAX(guaranteed, actual) per F11.4)
      const fnEstimate = (ev.functions || []).reduce((sum, f) => {
        const billablePlates = Math.max(Number(f.guaranteed_guests || 0), Number(f.actual_guests || 0));
        return sum + billablePlates * Number(f.plate_rate || 0);
      }, 0);
      const servicesPrice = evServices.reduce((s, x) => s + Number(x.customer_price || 0), 0);
      const billedTotal = evBills.length
        ? evBills.reduce((s, b) => s + Number(b.grand_total || 0), 0)
        : Math.round((fnEstimate + servicesPrice) * 1.05);

      const received = ledger
        .filter((l) => l.event_id === ev.id && l.entry_type === 'receipt')
        .reduce((s, l) => s + Number(l.amount || 0), 0);

      const fnIds = new Set((ev.functions || []).map((f) => f.id));
      const cookCost = cookAssignments
        .filter((a) => fnIds.has(a.function_id))
        .reduce((s, a) => s + Number(a.agreed_pay || 0), 0);
      const staffCost = staffBookings
        .filter((b) => fnIds.has(b.function_id))
        .reduce((s, b) => s + Number(b.total_pay || 0), 0);
      const groceryCost = groceryOrders
        .filter((g) => fnIds.has(g.function_id))
        .reduce((s, g) => s + Number(g.amount || 0), 0);
      const vendorServiceCost = evServices.reduce((s, x) => s + Number(x.vendor_cost || 0), 0);
      const directExpenses = ledger
        .filter((l) => l.event_id === ev.id && (l.entry_type === 'expense' || l.entry_type === 'payment'))
        .reduce((s, l) => s + Number(l.amount || 0), 0);

      const estimatedCost = Math.max(directExpenses, cookCost + staffCost + groceryCost + vendorServiceCost);
      const profit = billedTotal - estimatedCost;

      return {
        eventId: ev.id,
        referenceCode: ev.reference_code,
        title: ev.title,
        customerName: ev.customer?.name || '',
        status: ev.status,
        eventDate: ev.event_date,
        billedTotal,
        received,
        balanceToCollect: Math.max(0, billedTotal - received),
        estimatedCost,
        profit
      };
    });

  const toCollect = eventReports
    .filter((r) => r.status === 'confirmed' || r.status === 'completed' || r.received > 0)
    .reduce((s, r) => s + r.balanceToCollect, 0);

  // Payables (committed vendor services + cooks + staff + billed groceries minus payments made)
  const totalVendorCommitments =
    services.reduce((s, x) => s + Number(x.vendor_cost || 0), 0) +
    cookAssignments.reduce((s, a) => s + Number(a.agreed_pay || 0), 0) +
    staffBookings.reduce((s, b) => s + Number(b.total_pay || 0), 0) +
    groceryOrders.filter((g) => g.status === 'billed' || g.status === 'ordered').reduce((s, g) => s + Number(g.amount || 0), 0);
  const toPay = Math.max(0, totalVendorCommitments - totalPayments);

  // GST Register (PRD F9.8, F11.14)
  const taxInvoices = bills.filter((b) => b.bill_type === 'tax_invoice' && b.status === 'issued');
  const gstOutputCgst = taxInvoices.reduce((s, b) => s + Number(b.cgst_amount || 0), 0);
  const gstOutputSgst = taxInvoices.reduce((s, b) => s + Number(b.sgst_amount || 0), 0);
  const gstTotal = gstOutputCgst + gstOutputSgst;

  // Group Day Book by entry_date (F9.6)
  const dayBookMap = new Map();
  for (const l of ledger) {
    const d = l.entry_date || l.created_at.slice(0, 10);
    if (!dayBookMap.has(d)) dayBookMap.set(d, []);
    dayBookMap.get(d).push(l);
  }
  const dayBook = Array.from(dayBookMap.entries()).map(([date, entries]) => ({ date, entries }));

  // Profit & Loss and Balance Sheet (F9.8, F11.14)
  const totalInvoicedRevenue = taxInvoices.reduce((s, b) => s + Number(b.subtotal || 0), 0);
  const recognizedRevenue = Math.max(totalInvoicedRevenue, totalReceipts);
  const operatingOutflow = totalPayments + totalExpenses;
  const netProfit = recognizedRevenue - operatingOutflow;

  const balanceSheet = {
    assets: {
      cashInHand: cash,
      bankBalance: bank,
      accountsReceivable: toCollect,
      totalAssets: cash + bank + toCollect
    },
    liabilitiesAndEquity: {
      accountsPayable: toPay,
      gstPayable: gstTotal,
      retainedEarnings: cash + bank + toCollect - toPay - gstTotal,
      totalLiabilitiesAndEquity: cash + bank + toCollect
    }
  };

  const trialBalance = [
    { account: 'Cash in Hand', debit: Math.max(0, cash), credit: cash < 0 ? Math.abs(cash) : 0 },
    { account: 'Bank Account', debit: Math.max(0, bank), credit: bank < 0 ? Math.abs(bank) : 0 },
    { account: 'Accounts Receivable (To Collect)', debit: toCollect, credit: 0 },
    { account: 'Vendor & Direct Expenses', debit: operatingOutflow, credit: 0 },
    { account: 'Catering Sales & Receipts', debit: 0, credit: recognizedRevenue },
    { account: 'Accounts Payable (To Pay)', debit: 0, credit: toPay },
    { account: 'Output GST (CGST + SGST)', debit: 0, credit: gstTotal }
  ];

  return {
    header: { cash, bank, toCollect, toPay, receivedThisMonth },
    dayBook,
    bills,
    ledger,
    eventReports,
    gstRegister: {
      sacCode: '996334',
      cgstTotal: gstOutputCgst,
      sgstTotal: gstOutputSgst,
      gstTotal,
      invoices: taxInvoices
    },
    profitAndLoss: {
      revenue: recognizedRevenue,
      paymentsAndVendors: totalPayments,
      expenses: totalExpenses,
      netProfit
    },
    balanceSheet,
    trialBalance,
    periodLocks
  };
}

router.get('/summary', async (req, res, next) => {
  try {
    res.json(await buildAccountsSummary(req.user.tenant_id));
  } catch (err) {
    next(err);
  }
});

/**
 * Raise Quotation, Booking Slip, or GST Tax Invoice (SAC 996334) — PRD F9.1, F11.4, F11.12
 */
router.post('/bills', async (req, res, next) => {
  try {
    const ev = await store.getEventById(req.user.tenant_id, req.body.event_id);
    if (!ev) return res.status(404).json({ error: 'Event not found.' });

    const fn = req.body.function_id ? (ev.functions || []).find((f) => f.id === req.body.function_id) : ev.functions?.[0];
    const services = await ops.listEventServices(req.user.tenant_id, ev.id);
    const servicesTotal = services
      .filter((s) => !fn || !s.function_id || s.function_id === fn.id)
      .reduce((sum, s) => sum + Number(s.customer_price || 0), 0);

    // PRD F11.4: Bill uses MAX(guaranteed_guests, actual_guests)
    const guestCount =
      Number(req.body.guest_count) ||
      Math.max(Number(fn?.guaranteed_guests || 0), Number(fn?.actual_guests || 0));
    const plateRate = Number(req.body.plate_rate ?? fn?.plate_rate ?? 0);

    const bill = await ops.createBill(req.user.tenant_id, {
      event_id: ev.id,
      function_id: fn?.id || null,
      bill_type: ['quotation', 'booking_slip', 'tax_invoice'].includes(req.body.bill_type) ? req.body.bill_type : 'tax_invoice',
      guest_count: guestCount,
      plate_rate: plateRate,
      services_total: req.body.services_total !== undefined ? Number(req.body.services_total) : servicesTotal,
      cgst_rate: req.body.cgst_rate !== undefined ? Number(req.body.cgst_rate) : 2.5,
      sgst_rate: req.body.sgst_rate !== undefined ? Number(req.body.sgst_rate) : 2.5
    });

    await store.appendAuditLog(
      req.user.tenant_id,
      req.user.id,
      req.user.role,
      'BILL_ISSUED',
      'bill',
      bill.id,
      { bill_no: bill.bill_no, bill_type: bill.bill_type, grand_total: bill.grand_total },
      req.ip
    );

    res.status(201).json({ bill });
  } catch (err) {
    next(err);
  }
});

/**
 * Post Receipt / Payment / Expense / Transfer (PRD F9.2, F9.3, F9.5, S28, S29)
 */
router.post('/ledger', async (req, res, next) => {
  try {
    const amount = Number(req.body.amount || 0);
    if (amount <= 0) return res.status(400).json({ error: 'Amount must be greater than zero.' });

    const entryType = ['receipt', 'payment', 'expense', 'transfer'].includes(req.body.entry_type)
      ? req.body.entry_type
      : 'receipt';
    const paymentMode = ['Bank', 'UPI', 'Cheque', 'Cash'].includes(req.body.payment_mode) ? req.body.payment_mode : 'UPI';

    const entry = await ops.appendLedgerEntry(
      req.user.tenant_id,
      {
        event_id: req.body.event_id || null,
        function_id: req.body.function_id || null,
        bill_id: req.body.bill_id || null,
        entry_type: entryType,
        account_bucket: paymentMode === 'Cash' ? 'cash' : req.body.account_bucket || 'bank',
        to_bucket: req.body.to_bucket || null,
        party_name: sanitizeText(req.body.party_name, 120),
        payment_mode: paymentMode,
        purpose: sanitizeText(req.body.purpose || 'Advance', 80),
        reference_no: sanitizeText(req.body.reference_no, 80),
        amount,
        entry_date: /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.entry_date || ''))
          ? req.body.entry_date
          : new Date().toISOString().slice(0, 10),
        notes: sanitizeText(req.body.notes, 300)
      },
      req.user.id
    );

    await store.appendAuditLog(
      req.user.tenant_id,
      req.user.id,
      req.user.role,
      `LEDGER_${entryType.toUpperCase()}`,
      'ledger_entry',
      entry.id,
      { voucher_no: entry.voucher_no, amount: entry.amount, mode: entry.payment_mode },
      req.ip
    );

    // Generate WhatsApp receipt message if receipt (PRD F9.3)
    let whatsappUrl = null;
    if (entry.entry_type === 'receipt') {
      const tenant = await store.getTenantById(req.user.tenant_id);
      const receiptText = [
        `*${tenant.company_name} — PAYMENT RECEIPT*`,
        `Voucher: ${entry.voucher_no}`,
        `Date: ${entry.entry_date}`,
        `Received From: ${entry.party_name || 'Valued Client'}`,
        `Amount: ₹${Number(entry.amount).toLocaleString('en-IN')}`,
        `Mode: ${entry.payment_mode}${entry.reference_no ? ` (Ref: ${entry.reference_no})` : ''}`,
        `For: ${entry.purpose}`,
        `Thank you!`
      ].join('\n');
      whatsappUrl = `https://wa.me/?text=${encodeURIComponent(receiptText)}`;
    }

    res.status(201).json({ entry, whatsappUrl });
  } catch (err) {
    next(err);
  }
});

/**
 * Cancel / Reverse a receipt or voucher via append-only reversing entry (PRD S28, S46)
 */
router.post('/ledger/:id/reverse', async (req, res, next) => {
  try {
    const reversal = await ops.reverseLedgerEntry(
      req.user.tenant_id,
      req.params.id,
      sanitizeText(req.body.reason, 200),
      req.user.id
    );
    await store.appendAuditLog(
      req.user.tenant_id,
      req.user.id,
      req.user.role,
      'LEDGER_REVERSAL',
      'ledger_entry',
      reversal.id,
      { reverses_id: req.params.id, voucher_no: reversal.voucher_no },
      req.ip
    );
    res.status(201).json({ reversal });
  } catch (err) {
    next(err);
  }
});

router.post('/period-lock', async (req, res, next) => {
  try {
    const periodYm = String(req.body.period_ym || '').trim();
    if (!/^\d{4}-\d{2}$/.test(periodYm)) {
      return res.status(400).json({ error: 'Specify period as YYYY-MM.' });
    }
    const lock = await ops.lockPeriod(req.user.tenant_id, periodYm, req.user.id);
    await store.appendAuditLog(req.user.tenant_id, req.user.id, req.user.role, 'PERIOD_LOCKED', 'period_lock', lock.id, { periodYm }, req.ip);
    res.json({ lock });
  } catch (err) {
    next(err);
  }
});

/**
 * Export Books for Accountant: CSV (Excel) or Tally XML (PRD F9.9, F11.14, S45)
 */
router.get('/export', async (req, res, next) => {
  try {
    const summary = await buildAccountsSummary(req.user.tenant_id);
    const format = req.query.format === 'tally' ? 'tally' : 'csv';

    await store.appendAuditLog(req.user.tenant_id, req.user.id, req.user.role, 'BOOKS_EXPORTED', 'accounts', format, {}, req.ip);

    if (format === 'tally') {
      const vouchersXml = summary.ledger
        .map(
          (l) => `
          <TALLYMESSAGE xmlns:UDF="TallyUDF">
            <VOUCHER VCHTYPE="${escapeHtml(l.entry_type.toUpperCase())}" ACTION="Create">
              <DATE>${escapeHtml(String(l.entry_date || '').replace(/-/g, ''))}</DATE>
              <VOUCHERNUMBER>${escapeHtml(l.voucher_no)}</VOUCHERNUMBER>
              <PARTYLEDGERNAME>${escapeHtml(l.party_name || 'Cash/Bank')}</PARTYLEDGERNAME>
              <NARRATION>${escapeHtml(`${l.purpose} (${l.payment_mode}) ${l.reference_no || ''}`)}</NARRATION>
              <AMOUNT>${Number(l.amount || 0).toFixed(2)}</AMOUNT>
            </VOUCHER>
          </TALLYMESSAGE>`
        )
        .join('');

      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA><REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME></REQUESTDESC><REQUESTDATA>${vouchersXml}</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>`;
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="aerosky-tally-vouchers.xml"');
      return res.send(xml);
    }

    const rows = [['Date', 'Voucher No', 'Type', 'Bucket', 'Party', 'Mode', 'Purpose', 'Ref', 'Amount (INR)', 'Reversal']];
    for (const l of summary.ledger) {
      rows.push([
        l.entry_date,
        l.voucher_no,
        l.entry_type,
        l.account_bucket,
        l.party_name,
        l.payment_mode,
        l.purpose,
        l.reference_no,
        l.amount,
        l.is_reversal ? 'YES' : 'NO'
      ]);
    }
    const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="aerosky-daybook-books.csv"');
    return res.send(csv);
  } catch (err) {
    next(err);
  }
});

router.buildAccountsSummary = buildAccountsSummary;
module.exports = router;
