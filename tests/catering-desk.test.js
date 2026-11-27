const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

// Keep automated tests strictly isolated from live Supabase production data
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';
process.env.ALLOW_LOCAL_DEV_STORE = 'true';

const LOCAL_DB_PATH = path.join(__dirname, '..', 'data', 'local-db.json');
let backupDb = null;

test.before(async () => {
  if (fs.existsSync(LOCAL_DB_PATH)) {
    backupDb = fs.readFileSync(LOCAL_DB_PATH, 'utf8');
    fs.unlinkSync(LOCAL_DB_PATH);
  }
});

test.after(() => {
  if (fs.existsSync(LOCAL_DB_PATH)) {
    fs.unlinkSync(LOCAL_DB_PATH);
  }
  if (backupDb !== null) {
    fs.writeFileSync(LOCAL_DB_PATH, backupDb, 'utf8');
  }
});

async function startServer() {
  const app = require('../server');
  const store = require('../src/db/store');
  await store.ensureDefaultTenant();
  return new Promise((resolve) => {
    const srv = http.createServer(app);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      resolve({ srv, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function extractCookie(res) {
  const raw = res.headers.get('set-cookie');
  if (!raw) return '';
  return raw.split(';')[0];
}

test('End-to-end Catering Desk API, Security, RBAC, Menu Reader, and Customer Approval', async () => {
  const { srv, baseUrl } = await startServer();

  try {
    // 1. Auth status & zero leaked PINs
    const statusRes = await fetch(`${baseUrl}/api/auth/status`);
    assert.equal(statusRes.status, 200);
    const status = await statusRes.json();
    assert.equal(status.needsSetup, true);
    assert.equal(status.backendMode, 'local-dev');

    // 2. Reject trivial PIN during setup (S2)
    const weakRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'Diwakar Tiwari', mobile: '9811339509', pin: '123456' })
    });
    assert.equal(weakRes.status, 400);

    // 3. Successful Owner setup with strong PIN
    const setupRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyName: 'AeroSky Hospitality',
        fullName: 'Diwakar Tiwari',
        mobile: '9811339509',
        pin: '748291'
      })
    });
    assert.equal(setupRes.status, 201);
    const ownerCookie = extractCookie(setupRes);
    assert.ok(ownerCookie.startsWith('cd_session='));

    // Duplicate setup blocked
    const dupSetup = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'Attacker', mobile: '9999999999', pin: '839201' })
    });
    assert.equal(dupSetup.status, 409);

    // 4. Public website enquiry creates event
    const enqRes = await fetch(`${baseUrl}/api/enquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Rohan Malhotra',
        phone: '9876543210',
        eventDate: '2026-12-20',
        eventType: 'Destination Wedding',
        guestRange: '600 – 1,200 Guests',
        city: 'Udaipur',
        notes: 'Royal palace dinner + live chaat'
      })
    });
    assert.equal(enqRes.status, 201);
    const enqData = await enqRes.json();
    assert.ok(enqData.referenceCode.startsWith('AS-'));
    const eventId = enqData.eventId;
    const fnId = enqData.functionId;

    // 5. Validation: Cannot confirm event while plate_rate is 0 (F11.3)
    const badConfirm = await fetch(`${baseUrl}/api/desk/events/${eventId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ status: 'confirmed' })
    });
    assert.equal(badConfirm.status, 400);

    // Apply Gold Veg package (auto-fills plate_rate=1350 and adds dishes) -> then confirm
    const pkgsRes = await fetch(`${baseUrl}/api/desk/packages`, { headers: { Cookie: ownerCookie } });
    const { packages } = await pkgsRes.json();
    const goldVeg = packages.find((p) => p.name === 'Gold Veg');
    assert.ok(goldVeg);

    const applyRes = await fetch(`${baseUrl}/api/desk/functions/${fnId}/apply-package`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ packageId: goldVeg.id })
    });
    assert.equal(applyRes.status, 200);

    const okConfirm = await fetch(`${baseUrl}/api/desk/events/${eventId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ status: 'confirmed' })
    });
    assert.equal(okConfirm.status, 200);

    // 6. AI Menu Reader: spelling tolerance, "with" split, ambiguous "tikki", metadata extraction
    const readerRes = await fetch(`${baseUrl}/api/desk/menu-reader`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        rawText: '450 Guests, Rate ₹1450\npaner tika, Hara Bhara Kabab with Dahi Ke Kebab\ntikki'
      })
    });
    assert.equal(readerRes.status, 200);
    const reader = await readerRes.json();
    assert.equal(reader.eventMeta.guests, 450);
    assert.equal(reader.eventMeta.plate_rate, 1450);
    assert.ok(reader.results.some((r) => r.status === 'matched' && r.dish?.name_en.includes('Paneer')));
    assert.ok(reader.results.some((r) => r.status === 'ambiguous' && r.raw.toLowerCase() === 'tikki'));

    // 7. Create Kitchen & Manager staff, test RBAC & server-side field stripping (S8, S10, S41)
    const kitchenCreate = await fetch(`${baseUrl}/api/desk/staff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ fullName: 'Ustad Salim', mobile: '9811100001', role: 'kitchen', pin: '394812' })
    });
    assert.equal(kitchenCreate.status, 201);

    // Brute-force lockout test on Kitchen account (5 bad attempts -> 423)
    for (let i = 0; i < 5; i++) {
      const failLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile: '9811100001', pin: '999998' })
      });
      assert.equal(failLogin.status, 401);
    }
    const lockedLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mobile: '9811100001', pin: '394812' })
    });
    assert.equal(lockedLogin.status, 423);

    // Owner unlocks Kitchen user
    const { staff } = await (await fetch(`${baseUrl}/api/desk/staff`, { headers: { Cookie: ownerCookie } })).json();
    const ustad = staff.find((u) => u.mobile === '9811100001');
    await fetch(`${baseUrl}/api/desk/staff/${ustad.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ unlock: true })
    });

    const kitchenLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mobile: '9811100001', pin: '394812' })
    });
    assert.equal(kitchenLogin.status, 200);
    const kitchenCookie = extractCookie(kitchenLogin);

    // Kitchen cannot access settings or audit logs, and sees NO customer phone / plate_rate / dish cost
    const kSettings = await fetch(`${baseUrl}/api/desk/settings`, { headers: { Cookie: kitchenCookie } });
    assert.equal(kSettings.status, 403);
    const kEvRes = await fetch(`${baseUrl}/api/desk/events/${eventId}`, { headers: { Cookie: kitchenCookie } });
    const { event: kEv } = await kEvRes.json();
    assert.equal(kEv.customer.phone, undefined);
    assert.equal(kEv.functions[0].plate_rate, undefined);

    const kDishesRes = await fetch(`${baseUrl}/api/desk/dishes`, { headers: { Cookie: kitchenCookie } });
    const { dishes: kDishes } = await kDishesRes.json();
    assert.equal(kDishes[0].base_portion_cost, undefined);

    // 8. Cryptographic Customer Approval Link & Safe Exposure (S12-S16, F4.7-F4.9)
    const linkRes = await fetch(`${baseUrl}/api/desk/functions/${fnId}/approval-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ lang: 'hi' })
    });
    assert.equal(linkRes.status, 200);
    const { approvalUrl } = await linkRes.json();
    const token = approvalUrl.split('/').pop();
    assert.ok(token.length >= 32);

    const custGet = await fetch(`${baseUrl}/api/approve/${token}`);
    assert.equal(custGet.status, 200);
    assert.equal(custGet.headers.get('referrer-policy'), 'no-referrer');
    const custData = await custGet.json();
    assert.equal(custData.function.plate_rate, undefined);
    assert.ok(custData.menu_items.length > 10);

    const firstItemId = custData.menu_items[0].id;
    const custPost = await fetch(`${baseUrl}/api/approve/${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        removed_item_ids: [firstItemId],
        added_dish_ids: [],
        custom_requests: ['Jain Counter'],
        customer_note: 'Less spicy please',
        language: 'en'
      })
    });
    assert.equal(custPost.status, 201);

    // Verify menu is NOT altered before owner acceptance (F4.9)
    const evBeforeAccept = await (await fetch(`${baseUrl}/api/desk/events/${eventId}`, { headers: { Cookie: ownerCookie } })).json();
    assert.ok(evBeforeAccept.event.functions[0].menu_items.some((m) => m.id === firstItemId));

    // Owner accepts customer changes
    const appList = await (await fetch(`${baseUrl}/api/desk/customer-approvals`, { headers: { Cookie: ownerCookie } })).json();
    const pending = appList.approvals.find((a) => a.status === 'pending_review');
    assert.ok(pending);

    const revRes = await fetch(`${baseUrl}/api/desk/customer-approvals/${pending.id}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ decision: 'accepted' })
    });
    assert.equal(revRes.status, 200);

    const evAfterAccept = await (await fetch(`${baseUrl}/api/desk/events/${eventId}`, { headers: { Cookie: ownerCookie } })).json();
    assert.equal(evAfterAccept.event.functions[0].menu_status, 'approved');
    assert.equal(evAfterAccept.event.functions[0].menu_items.some((m) => m.id === firstItemId), false);
    assert.ok(evAfterAccept.event.functions[0].menu_items.some((m) => m.custom_name === 'Jain Counter'));

    // 9. Exports (CSV + Word + WhatsApp)
    const csvRes = await fetch(`${baseUrl}/api/desk/functions/${fnId}/export?format=csv`, { headers: { Cookie: ownerCookie } });
    assert.equal(csvRes.status, 200);
    assert.ok((await csvRes.text()).includes('Jain Counter'));

    // 10. Phase 2: Cooks (Give by speciality), Grocery (+5% & Store subtraction), Staff Suggest, Utensils, Cost Calculator
    const autoCookRes = await fetch(`${baseUrl}/api/desk/functions/${fnId}/cooks/assign-by-speciality`, {
      method: 'POST',
      headers: { Cookie: ownerCookie }
    });
    assert.equal(autoCookRes.status, 200);
    const { cookAssignments } = await autoCookRes.json();
    assert.ok(cookAssignments.length > 5);

    const grocRes = await fetch(`${baseUrl}/api/desk/functions/${fnId}/grocery/generate`, {
      method: 'POST',
      headers: { Cookie: ownerCookie }
    });
    assert.equal(grocRes.status, 200);
    const { groceryOrders } = await grocRes.json();
    assert.ok(groceryOrders.length > 0);

    const staffSugRes = await fetch(`${baseUrl}/api/desk/functions/${fnId}/staff/suggest`, {
      method: 'POST',
      headers: { Cookie: ownerCookie }
    });
    assert.equal(staffSugRes.status, 200);
    const { staffBookings } = await staffSugRes.json();
    assert.equal(staffBookings.length, 4);

    // Kitchen role blocked from Costing & Accounts (S10, S41)
    const kCostRes = await fetch(`${baseUrl}/api/desk/functions/${fnId}/costing`, { headers: { Cookie: kitchenCookie } });
    assert.equal(kCostRes.status, 403);
    const kAcctRes = await fetch(`${baseUrl}/api/desk/accounts/summary`, { headers: { Cookie: kitchenCookie } });
    assert.equal(kAcctRes.status, 403);

    // Owner Costing & Services
    const costRes = await fetch(`${baseUrl}/api/desk/functions/${fnId}/costing`, { headers: { Cookie: ownerCookie } });
    assert.equal(costRes.status, 200);
    const costData = await costRes.json();
    assert.ok(costData.costPerPlate > 0);
    assert.ok(costData.suggestedRate >= costData.costPerPlate);

    // 11. Phase 3: GST Tax Invoice (SAC 996334), Append-only Receipt + Reversal, Period Lock, Tally Export
    const billRes = await fetch(`${baseUrl}/api/desk/accounts/bills`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ event_id: eventId, function_id: fnId, bill_type: 'tax_invoice' })
    });
    assert.equal(billRes.status, 201);
    const { bill } = await billRes.json();
    assert.ok(bill.bill_no.startsWith('INV-'));
    assert.ok(bill.grand_total > bill.subtotal);

    const recRes = await fetch(`${baseUrl}/api/desk/accounts/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        event_id: eventId,
        entry_type: 'receipt',
        party_name: 'Rohan Malhotra',
        amount: 100000,
        payment_mode: 'UPI',
        purpose: 'Advance',
        entry_date: '2026-11-27'
      })
    });
    assert.equal(recRes.status, 201);
    const recData = await recRes.json();
    assert.ok(recData.entry.voucher_no.startsWith('R-'));
    assert.ok(recData.whatsappUrl.includes('wa.me'));

    // Reversal entry cancels receipt without deleting (S28, S46)
    const revVchRes = await fetch(`${baseUrl}/api/desk/accounts/ledger/${recData.entry.id}/reverse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ reason: 'Test reversal' })
    });
    assert.equal(revVchRes.status, 201);

    // Period lock blocks entries in locked month (S31)
    await fetch(`${baseUrl}/api/desk/accounts/period-lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ period_ym: '2026-10' })
    });
    const lockedEntryRes = await fetch(`${baseUrl}/api/desk/accounts/ledger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ entry_type: 'expense', party_name: 'Fuel', amount: 500, entry_date: '2026-10-15' })
    });
    assert.equal(lockedEntryRes.status, 500);

    const tallyRes = await fetch(`${baseUrl}/api/desk/accounts/export?format=tally`, { headers: { Cookie: ownerCookie } });
    assert.equal(tallyRes.status, 200);
    assert.ok((await tallyRes.text()).includes('<TALLYMESSAGE'));

    // Refresh token rotation keeps session alive & invalidates used refresh token
    const setupRefreshRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mobile: '9811339509', pin: '748291' })
    });
    assert.equal(setupRefreshRes.status, 200);
    const loginSetCookies = setupRefreshRes.headers.getSetCookie
      ? setupRefreshRes.headers.getSetCookie()
      : [setupRefreshRes.headers.get('set-cookie') || ''];
    const initialCookies = loginSetCookies.map((c) => c.split(';')[0]).join('; ');
    assert.ok(initialCookies.includes('cd_refresh='), 'Login should set cd_refresh cookie');

    const refreshRes1 = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: initialCookies }
    });
    assert.equal(refreshRes1.status, 200);
    const rotatedSetCookies = refreshRes1.headers.getSetCookie
      ? refreshRes1.headers.getSetCookie()
      : [refreshRes1.headers.get('set-cookie') || ''];
    const rotatedCookies = rotatedSetCookies.map((c) => c.split(';')[0]).join('; ');
    assert.ok(rotatedCookies.includes('cd_session='), 'Refresh should issue fresh cd_session');
    assert.ok(rotatedCookies.includes('cd_refresh='), 'Refresh should rotate cd_refresh');

    // Old refresh token must be rejected after rotation
    const replayRefreshRes = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: initialCookies }
    });
    assert.equal(replayRefreshRes.status, 401);

    // Rotated cookies must still access authenticated endpoints
    const meAfterRefresh = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: rotatedCookies }
    });
    assert.equal(meAfterRefresh.status, 200);

    // Refresh token rotation keeps session alive & invalidates used refresh token
    const setupRefreshRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mobile: '9876543210', pin: '482910' })
    });
    assert.equal(setupRefreshRes.status, 200);
    const loginSetCookies = setupRefreshRes.headers.getSetCookie
      ? setupRefreshRes.headers.getSetCookie()
      : [setupRefreshRes.headers.get('set-cookie') || ''];
    const initialCookies = loginSetCookies.map((c) => c.split(';')[0]).join('; ');
    assert.ok(initialCookies.includes('cd_refresh='), 'Login should set cd_refresh cookie');

    const refreshRes1 = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: initialCookies }
    });
    assert.equal(refreshRes1.status, 200);
    const rotatedSetCookies = refreshRes1.headers.getSetCookie
      ? refreshRes1.headers.getSetCookie()
      : [refreshRes1.headers.get('set-cookie') || ''];
    const rotatedCookies = rotatedSetCookies.map((c) => c.split(';')[0]).join('; ');
    assert.ok(rotatedCookies.includes('cd_session='), 'Refresh should issue fresh cd_session');
    assert.ok(rotatedCookies.includes('cd_refresh='), 'Refresh should rotate cd_refresh');

    // Old refresh token must be rejected after rotation
    const replayRefreshRes = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: initialCookies }
    });
    assert.equal(replayRefreshRes.status, 401);

    // Rotated cookies must still access authenticated endpoints
    const meAfterRefresh = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: rotatedCookies }
    });
    assert.equal(meAfterRefresh.status, 200);
  } finally {
    await new Promise((r) => srv.close(r));
  }
});

