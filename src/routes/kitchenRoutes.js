const express = require('express');
const store = require('../db/store');
const ops = require('../db/operationsStore');
const { sanitizeText } = require('../security/auth');
const { requireAuth, requireRole, requirePermission } = require('../middleware/authMiddleware');

const router = express.Router();
router.use(requireAuth);

function stripKitchenFinancials(role, payload) {
  if (role !== 'kitchen' && role !== 'manager') return payload;
  const copy = JSON.parse(JSON.stringify(payload));
  if (Array.isArray(copy.cooks)) {
    copy.cooks.forEach((c) => {
      delete c.default_rate;
    });
  }
  if (Array.isArray(copy.cookAssignments)) {
    copy.cookAssignments.forEach((a) => {
      delete a.agreed_pay;
    });
  }
  if (Array.isArray(copy.groceryOrders)) {
    copy.groceryOrders.forEach((g) => {
      delete g.rate;
      delete g.amount;
    });
  }
  if (Array.isArray(copy.staffBookings)) {
    copy.staffBookings.forEach((s) => {
      delete s.pay_per_head;
      delete s.total_pay;
    });
  }
  return copy;
}

/* ============================================================================
 * 1. ACROSS-EVENTS KITCHEN HUB (PRD F11.1, F11.2, F6.10)
 * ========================================================================== */
router.get('/kitchen/overview', async (req, res, next) => {
  try {
    const [events, cooks, assignments, groceryOrders, storeItems, utensils, movements] = await Promise.all([
      store.listEvents(req.user.tenant_id),
      ops.listCooks(req.user.tenant_id),
      ops.listCookAssignments(req.user.tenant_id),
      ops.listGroceryOrders(req.user.tenant_id),
      ops.listStoreItems(req.user.tenant_id),
      ops.listUtensilsMaster(req.user.tenant_id),
      ops.listUtensilMovements(req.user.tenant_id)
    ]);
    const clashes = ops.detectClashesFromData({ events, cooks, assignments, movements, utensils });

    const cookMap = new Map(cooks.map((c) => [c.id, c]));
    const fnMap = new Map();
    for (const ev of events) {
      for (const fn of ev.functions || []) {
        fnMap.set(fn.id, {
          functionId: fn.id,
          eventId: ev.id,
          eventTitle: ev.title,
          functionName: fn.name,
          date: fn.function_date || ev.event_date || '',
          guests: fn.guaranteed_guests || 0,
          status: ev.status
        });
      }
    }

    const enrichedAssignments = assignments.map((a) => ({
      ...a,
      cook_name: cookMap.get(a.cook_id)?.name || 'Cook',
      cook_speciality: cookMap.get(a.cook_id)?.speciality || '',
      fn_meta: fnMap.get(a.function_id) || null
    }));

    const payload = stripKitchenFinancials(req.user.role, {
      cooks,
      cookAssignments: enrichedAssignments,
      groceryOrders,
      storeItems,
      utensils,
      utensilMovements: movements.map((m) => ({ ...m, fn_meta: fnMap.get(m.function_id) || null })),
      clashes,
      functions: Array.from(fnMap.values())
    });

    res.json(payload);
  } catch (err) {
    next(err);
  }
});

/* ============================================================================
 * 2. PER-FUNCTION KITCHEN (Cooks, Grocery, Staff, Utensils)
 * ========================================================================== */
router.get('/functions/:fnId/kitchen', async (req, res, next) => {
  try {
    const fn = await store.getFunctionById(req.user.tenant_id, req.params.fnId);
    if (!fn) return res.status(404).json({ error: 'Function not found.' });

    const [cooks, cookAssignments, groceryOrders, staffBookings, utensils, utensilMovements, clashes] = await Promise.all([
      ops.listCooks(req.user.tenant_id),
      ops.listCookAssignments(req.user.tenant_id, fn.id),
      ops.listGroceryOrders(req.user.tenant_id, [fn.id]),
      ops.listStaffBookings(req.user.tenant_id, fn.id),
      ops.listUtensilsMaster(req.user.tenant_id),
      ops.listUtensilMovements(req.user.tenant_id, fn.id),
      ops.detectClashes(req.user.tenant_id)
    ]);

    const cookMap = new Map(cooks.map((c) => [c.id, c]));
    const fnClashes = [
      ...clashes.cookClashes.filter((c) => c.functions.some((f) => f.functionId === fn.id)),
      ...clashes.utensilClashes.filter((u) => u.functions.some((f) => f.functionId === fn.id))
    ];

    res.json(
      stripKitchenFinancials(req.user.role, {
        cooks,
        cookAssignments: cookAssignments.map((a) => ({ ...a, cook_name: cookMap.get(a.cook_id)?.name || 'Cook' })),
        groceryOrders,
        staffBookings,
        utensils,
        utensilMovements,
        clashes: fnClashes
      })
    );
  } catch (err) {
    next(err);
  }
});

router.post('/cooks', requirePermission('events', 'full'), async (req, res, next) => {
  try {
    const name = sanitizeText(req.body.name, 100);
    if (!name) return res.status(400).json({ error: 'Cook name is required.' });
    const cook = await ops.createCook(req.user.tenant_id, {
      name,
      phone: sanitizeText(req.body.phone, 20),
      speciality: sanitizeText(req.body.speciality || 'Main Course & Paneer', 80),
      pay_basis: req.body.pay_basis,
      default_rate: Number(req.body.default_rate || 2500)
    });
    res.status(201).json({ cook });
  } catch (err) {
    next(err);
  }
});

router.post('/functions/:fnId/cooks/assign-by-speciality', requirePermission('events', 'full'), async (req, res, next) => {
  try {
    const assignments = await ops.autoAssignCooksBySpeciality(req.user.tenant_id, req.params.fnId);
    await store.appendAuditLog(req.user.tenant_id, req.user.id, req.user.role, 'COOKS_AUTO_ASSIGNED', 'event_function', req.params.fnId, { count: assignments.length }, req.ip);
    res.json({ cookAssignments: assignments });
  } catch (err) {
    next(err);
  }
});

router.post('/functions/:fnId/cooks/assign', requirePermission('events', 'full'), async (req, res, next) => {
  try {
    const fn = await store.getFunctionById(req.user.tenant_id, req.params.fnId);
    if (!fn) return res.status(404).json({ error: 'Function not found.' });
    const assigned = await ops.assignCookToDish(req.user.tenant_id, {
      function_id: fn.id,
      cook_id: req.body.cook_id,
      menu_item_id: req.body.menu_item_id || null,
      dish_name: sanitizeText(req.body.dish_name, 120),
      portions: Number(req.body.portions || fn.guaranteed_guests || 100),
      with_material: Boolean(req.body.with_material),
      pay_basis: req.body.pay_basis || 'per_day',
      agreed_pay: Number(req.body.agreed_pay || 0)
    });
    res.status(201).json({ assignment: assigned });
  } catch (err) {
    next(err);
  }
});

router.delete('/cook-assignments/:id', requirePermission('events', 'full'), async (req, res, next) => {
  try {
    await ops.deleteCookAssignment(req.user.tenant_id, req.params.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

/**
 * PRD 5.7 & S34: Cook sheet with ONLY that cook's dishes and NO rates/financials
 */
router.get('/functions/:fnId/cook-sheet', async (req, res, next) => {
  try {
    const fn = await store.getFunctionById(req.user.tenant_id, req.params.fnId);
    if (!fn) return res.status(404).json({ error: 'Function not found.' });
    const ev = await store.getEventById(req.user.tenant_id, fn.event_id);
    const [cooks, assignments, approvals] = await Promise.all([
      ops.listCooks(req.user.tenant_id),
      ops.listCookAssignments(req.user.tenant_id, fn.id),
      store.listCustomerApprovals(req.user.tenant_id)
    ]);
    const cookId = req.query.cookId || null;
    const cookMap = new Map(cooks.map((c) => [c.id, c]));
    const filtered = cookId ? assignments.filter((a) => a.cook_id === cookId) : assignments;

    // PRD F11.8: Customer notes (e.g. less spicy, Jain) flow through to kitchen
    const fnNotes = approvals
      .filter((a) => a.function_id === fn.id && a.customer_note)
      .map((a) => a.customer_note);

    const lines = [
      `*COOK SHEET — ${ev.title} (${fn.name})*`,
      `Date: ${fn.function_date || ev.event_date || 'TBD'} | Time: ${fn.start_time || ''}`,
      `Venue: ${[ev.venue, ev.city].filter(Boolean).join(', ') || 'TBD'}`,
      fnNotes.length ? `Customer Notes: ${fnNotes.join(' | ')}` : null,
      '-----------------------------------'
    ].filter(Boolean);

    for (const a of filtered) {
      const c = cookMap.get(a.cook_id);
      lines.push(`• ${a.dish_name} — ${a.portions} portions (${c?.name || 'Cook'}${a.with_material ? ', With Material' : ''})`);
    }

    const text = lines.join('\n');
    const cookPhone = cookId ? String(cookMap.get(cookId)?.phone || '').replace(/\D/g, '') : '';
    const waTarget = cookPhone.length === 10 ? `91${cookPhone}` : cookPhone;

    res.json({
      text,
      whatsappUrl: waTarget ? `https://wa.me/${waTarget}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`
    });
  } catch (err) {
    next(err);
  }
});

/* --- Grocery & Store --- */
router.post('/functions/:fnId/grocery/generate', requireRole('owner', 'manager', 'kitchen'), async (req, res, next) => {
  try {
    const orders = await ops.generateFunctionGrocery(req.user.tenant_id, req.params.fnId);
    res.json(stripKitchenFinancials(req.user.role, { groceryOrders: orders }));
  } catch (err) {
    next(err);
  }
});

router.patch('/grocery/:id', requireRole('owner', 'manager', 'kitchen'), async (req, res, next) => {
  try {
    const patch = { ...req.body };
    if (req.user.role !== 'owner' && req.user.role !== 'accounts') {
      delete patch.rate;
      delete patch.amount;
    }
    const updated = await ops.updateGroceryOrder(req.user.tenant_id, req.params.id, patch);
    if (!updated) return res.status(404).json({ error: 'Grocery item not found.' });

    // If issuing from store, deduct from store stock
    if (patch.issueFromStore && updated.item_name) {
      const storeItems = await ops.listStoreItems(req.user.tenant_id);
      const st = storeItems.find((s) => s.name.toLowerCase() === updated.item_name.toLowerCase());
      if (st) {
        const deduct = Math.min(st.in_store_qty, Number(patch.issueQty || updated.buy_qty || 0));
        await ops.upsertStoreItem(req.user.tenant_id, {
          name: st.name,
          in_store_qty: Number((st.in_store_qty - deduct).toFixed(2))
        });
      }
    }

    res.json({ item: updated });
  } catch (err) {
    next(err);
  }
});

/**
 * PRD F11.1 & S34: Combined Grocery Export (Supplier WhatsApp gets quantities ONLY, no rates; CSV includes columns)
 */
router.get('/grocery/export', async (req, res, next) => {
  try {
    const fnIds = req.query.functionIds ? String(req.query.functionIds).split(',').filter(Boolean) : null;
    const orders = await ops.listGroceryOrders(req.user.tenant_id, fnIds);

    // Combine same item across ticked events
    const combined = new Map();
    for (const o of orders) {
      const key = `${o.item_name.toLowerCase()}|${o.unit}`;
      if (!combined.has(key)) {
        combined.set(key, { ...o });
      } else {
        const cur = combined.get(key);
        cur.needed_qty = Number((cur.needed_qty + Number(o.needed_qty || 0)).toFixed(2));
        cur.in_store_qty = Number((cur.in_store_qty + Number(o.in_store_qty || 0)).toFixed(2));
        cur.buy_qty = Number((cur.buy_qty + Number(o.buy_qty || 0)).toFixed(2));
        cur.amount = Number(cur.amount || 0) + Number(o.amount || 0);
      }
    }
    const list = Array.from(combined.values());

    if (req.query.format === 'csv') {
      const showMoney = req.user.role === 'owner' || req.user.role === 'accounts';
      const header = showMoney
        ? ['Category', 'Item', 'Hindi Name', 'Unit', 'Need', 'In Store', 'Buy', 'Amount (INR)', 'Status']
        : ['Category', 'Item', 'Hindi Name', 'Unit', 'Need', 'In Store', 'Buy', 'Status'];
      const rows = [header];
      for (const i of list) {
        const base = [i.category, i.item_name, i.name_hi || '', i.unit, i.needed_qty, i.in_store_qty, i.buy_qty];
        if (showMoney) base.push(i.amount || 0);
        base.push(i.status);
        rows.push(base);
      }
      const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="combined-grocery-list.csv"');
      return res.send(csv);
    }

    // Supplier WhatsApp text: quantities only (PRD S34)
    const lines = ['*GROCERY ORDER LIST*', '-----------------------------------'];
    for (const i of list.filter((x) => x.buy_qty > 0)) {
      lines.push(`• ${i.item_name}${i.name_hi ? ` (${i.name_hi})` : ''}: ${i.buy_qty} ${i.unit}`);
    }
    const text = lines.join('\n');
    res.json({ text, whatsappUrl: `https://wa.me/?text=${encodeURIComponent(text)}` });
  } catch (err) {
    next(err);
  }
});

router.post('/store', requireRole('owner', 'manager', 'kitchen'), async (req, res, next) => {
  try {
    const name = sanitizeText(req.body.name, 120);
    if (!name) return res.status(400).json({ error: 'Item name is required.' });
    const item = await ops.upsertStoreItem(req.user.tenant_id, {
      name,
      name_hi: sanitizeText(req.body.name_hi, 120),
      category: sanitizeText(req.body.category || 'Dry Grocery', 60),
      unit: sanitizeText(req.body.unit || 'kg', 20),
      in_store_qty: Number(req.body.in_store_qty || 0),
      default_rate: req.user.role === 'owner' ? Number(req.body.default_rate || 0) : undefined
    });
    res.json({ item });
  } catch (err) {
    next(err);
  }
});

/* --- Staff & Utensils --- */
router.post('/functions/:fnId/staff/suggest', requirePermission('events', 'full'), async (req, res, next) => {
  try {
    const rows = await ops.suggestStaffForFunction(req.user.tenant_id, req.params.fnId);
    res.json(stripKitchenFinancials(req.user.role, { staffBookings: rows }));
  } catch (err) {
    next(err);
  }
});

router.post('/functions/:fnId/staff', requirePermission('events', 'full'), async (req, res, next) => {
  try {
    const booking = await ops.upsertStaffBooking(req.user.tenant_id, req.params.fnId, req.body);
    res.status(201).json({ booking });
  } catch (err) {
    next(err);
  }
});

router.patch('/staff-bookings/:id', requirePermission('events', 'full'), async (req, res, next) => {
  try {
    const booking = await ops.upsertStaffBooking(req.user.tenant_id, req.body.function_id, { ...req.body, id: req.params.id });
    res.json({ booking });
  } catch (err) {
    next(err);
  }
});

router.post('/functions/:fnId/utensils', requireRole('owner', 'manager', 'kitchen'), async (req, res, next) => {
  try {
    const item_name = sanitizeText(req.body.item_name, 120);
    if (!item_name) return res.status(400).json({ error: 'Utensil name is required.' });
    const movement = await ops.upsertUtensilMovement(req.user.tenant_id, req.params.fnId, {
      utensil_id: req.body.utensil_id || null,
      item_name,
      sent_qty: Number(req.body.sent_qty || 0),
      returned_qty: Number(req.body.returned_qty || 0),
      notes: sanitizeText(req.body.notes, 200)
    });
    res.status(201).json({ movement });
  } catch (err) {
    next(err);
  }
});

router.patch('/utensil-movements/:id', requireRole('owner', 'manager', 'kitchen'), async (req, res, next) => {
  try {
    const movement = await ops.upsertUtensilMovement(req.user.tenant_id, req.body.function_id, {
      id: req.params.id,
      sent_qty: Number(req.body.sent_qty || 0),
      returned_qty: Number(req.body.returned_qty || 0),
      notes: sanitizeText(req.body.notes, 200)
    });
    res.json({ movement });
  } catch (err) {
    next(err);
  }
});

/* ============================================================================
 * 3. EVENT SERVICES & TO-DOS (PRD F6.6, F6.7)
 * ========================================================================== */
router.get('/events/:id/extras', async (req, res, next) => {
  try {
    const [services, todos] = await Promise.all([
      ops.listEventServices(req.user.tenant_id, req.params.id),
      ops.listEventTodos(req.user.tenant_id, req.params.id)
    ]);
    const safeServices =
      req.user.role === 'kitchen' || req.user.role === 'manager'
        ? services.map(({ customer_price, vendor_cost, ...rest }) => rest)
        : services;
    res.json({ services: safeServices, todos });
  } catch (err) {
    next(err);
  }
});

router.post('/events/:id/services', requirePermission('events', 'full'), async (req, res, next) => {
  try {
    const service_name = sanitizeText(req.body.service_name, 120);
    if (!service_name) return res.status(400).json({ error: 'Service name is required.' });
    const service = await ops.createEventService(req.user.tenant_id, req.params.id, {
      function_id: req.body.function_id || null,
      service_name,
      vendor_name: sanitizeText(req.body.vendor_name, 100),
      customer_price: Number(req.body.customer_price || 0),
      vendor_cost: Number(req.body.vendor_cost || 0),
      notes: sanitizeText(req.body.notes, 300)
    });
    res.status(201).json({ service });
  } catch (err) {
    next(err);
  }
});

router.delete('/services/:id', requirePermission('events', 'full'), async (req, res, next) => {
  try {
    await ops.deleteEventService(req.user.tenant_id, req.params.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/events/:id/todos', requirePermission('events', 'full'), async (req, res, next) => {
  try {
    const title = sanitizeText(req.body.title, 200);
    if (!title) return res.status(400).json({ error: 'To-do title is required.' });
    const todo = await ops.createEventTodo(req.user.tenant_id, req.params.id, {
      title,
      due_date: req.body.due_date || null
    });
    res.status(201).json({ todo });
  } catch (err) {
    next(err);
  }
});

router.patch('/todos/:id', requirePermission('events', 'full'), async (req, res, next) => {
  try {
    const todo = await ops.toggleEventTodo(req.user.tenant_id, req.params.id, req.body.is_done);
    res.json({ todo });
  } catch (err) {
    next(err);
  }
});

/* ============================================================================
 * 4. COST & MARGIN CALCULATOR (PRD 5.8, F8.1 - F8.5 — Owner & Accounts ONLY)
 * ========================================================================== */
router.get('/functions/:fnId/costing', requireRole('owner', 'accounts'), async (req, res, next) => {
  try {
    const fn = await store.getFunctionById(req.user.tenant_id, req.params.fnId);
    if (!fn) return res.status(404).json({ error: 'Function not found.' });

    const [menuItems, dishes, cookAssignments, staffBookings, overhead, services] = await Promise.all([
      store.getFunctionMenuItems(req.user.tenant_id, fn.id),
      store.listDishes(req.user.tenant_id),
      ops.listCookAssignments(req.user.tenant_id, fn.id),
      ops.listStaffBookings(req.user.tenant_id, fn.id),
      ops.getCostOverhead(req.user.tenant_id, fn.id),
      ops.listEventServices(req.user.tenant_id, fn.event_id)
    ]);

    const guests = Math.max(Number(fn.guaranteed_guests || 0), 1);
    const dishMap = new Map(dishes.map((d) => [d.id, d]));

    // Dish-by-dish costing (F8.5)
    const dishCostLines = menuItems.map((m) => {
      const d = m.dish_id ? dishMap.get(m.dish_id) : null;
      const portionCost = Number(d?.base_portion_cost || 25);
      // Portion share factor when multiple dishes exist in same menu
      const sharePct = 1.0;
      const perPlate = Number((portionCost * sharePct).toFixed(2));
      return {
        id: m.id,
        name: m.custom_name,
        category: m.category,
        perPlateCost: perPlate,
        totalCost: Math.round(perPlate * guests)
      };
    });

    const foodTotal = dishCostLines.reduce((s, x) => s + x.totalCost, 0);
    const cooksTotal = cookAssignments.reduce((s, a) => s + Number(a.agreed_pay || 0), 0);
    const staffTotal = staffBookings.reduce((s, b) => s + Number(b.total_pay || 0), 0);
    const gasOtherTotal = Number(overhead.gas_water_tissue_cost || 0) + Number(overhead.other_cost || 0);
    const totalCost = foodTotal + cooksTotal + staffTotal + gasOtherTotal;
    const costPerPlate = Number((totalCost / guests).toFixed(2));
    const plateRate = Number(fn.plate_rate || 0);
    const marginPct = plateRate > 0 ? Number((((plateRate - costPerPlate) / plateRate) * 100).toFixed(1)) : 0;

    const targetMargin = Math.min(85, Math.max(0, Number(overhead.target_margin_pct ?? 30)));
    const suggestedRate = Math.ceil(costPerPlate / Math.max(0.15, 1 - targetMargin / 100));

    res.json({
      guests,
      plateRate,
      costPerPlate,
      marginPct,
      targetMarginPct: targetMargin,
      suggestedRate,
      breakdown: {
        food: { total: foodTotal, perPlate: Number((foodTotal / guests).toFixed(2)) },
        cooks: { total: cooksTotal, perPlate: Number((cooksTotal / guests).toFixed(2)) },
        staff: { total: staffTotal, perPlate: Number((staffTotal / guests).toFixed(2)) },
        overheads: {
          gas_water_tissue_cost: Number(overhead.gas_water_tissue_cost || 0),
          other_cost: Number(overhead.other_cost || 0),
          total: gasOtherTotal,
          perPlate: Number((gasOtherTotal / guests).toFixed(2))
        }
      },
      totalCost,
      services,
      dishCostLines
    });
  } catch (err) {
    next(err);
  }
});

router.put('/functions/:fnId/costing', requireRole('owner', 'accounts'), async (req, res, next) => {
  try {
    const updated = await ops.upsertCostOverhead(req.user.tenant_id, req.params.fnId, req.body);
    res.json({ overhead: updated });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

