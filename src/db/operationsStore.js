const store = require('./store');
const { CATEGORY_SPECIALITY_MAP } = require('../data/kitchenSeed');

function isSupa() {
  return store.getBackendMode() === 'supabase';
}

function sb() {
  return store.getSupabaseClient();
}

/* ============================================================================
 * 1. COOKS & COOK ASSIGNMENTS + CLASH DETECTION (PRD 5.7, F6.10, F11.2)
 * ========================================================================== */

async function listCooks(tenantId) {
  if (isSupa()) {
    const { data, error } = await sb()
      .from('cooks')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('name', { ascending: true });
    if (error) throw error;
    return data || [];
  }
  const db = store.readLocalDb();
  return db.cooks.filter((c) => c.tenant_id === tenantId && c.is_active !== false);
}

async function createCook(tenantId, payload) {
  const record = {
    id: store.newId(),
    tenant_id: tenantId,
    name: payload.name,
    phone: payload.phone || '',
    speciality: payload.speciality || 'Main Course & Paneer',
    pay_basis: ['per_day', 'per_plate', 'per_contract'].includes(payload.pay_basis) ? payload.pay_basis : 'per_day',
    default_rate: Number(payload.default_rate || 2500),
    is_active: true,
    created_at: store.nowIso()
  };
  if (isSupa()) {
    const { data, error } = await sb().from('cooks').insert(record).select().single();
    if (error) throw error;
    return data;
  }
  const db = store.readLocalDb();
  db.cooks.push(record);
  store.writeLocalDb(db);
  return record;
}

async function listCookAssignments(tenantId, fnId = null) {
  if (isSupa()) {
    let q = sb().from('cook_assignments').select('*').eq('tenant_id', tenantId);
    if (fnId) q = q.eq('function_id', fnId);
    const { data, error } = await q.order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  }
  const db = store.readLocalDb();
  return db.cook_assignments.filter((a) => a.tenant_id === tenantId && (!fnId || a.function_id === fnId));
}

async function assignCookToDish(tenantId, payload) {
  const record = {
    id: store.newId(),
    tenant_id: tenantId,
    function_id: payload.function_id,
    cook_id: payload.cook_id,
    menu_item_id: payload.menu_item_id || null,
    dish_name: payload.dish_name,
    portions: Number(payload.portions || 100),
    with_material: Boolean(payload.with_material),
    pay_basis: ['per_day', 'per_plate', 'per_contract'].includes(payload.pay_basis) ? payload.pay_basis : 'per_day',
    agreed_pay: Number(payload.agreed_pay || 0),
    notes: payload.notes || '',
    created_at: store.nowIso()
  };
  if (isSupa()) {
    const { data, error } = await sb().from('cook_assignments').insert(record).select().single();
    if (error) throw error;
    return data;
  }
  const db = store.readLocalDb();
  db.cook_assignments.push(record);
  store.writeLocalDb(db);
  return record;
}

async function deleteCookAssignment(tenantId, assignmentId) {
  if (isSupa()) {
    const { error } = await sb().from('cook_assignments').delete().eq('tenant_id', tenantId).eq('id', assignmentId);
    if (error) throw error;
    return true;
  }
  const db = store.readLocalDb();
  db.cook_assignments = db.cook_assignments.filter((a) => !(a.tenant_id === tenantId && a.id === assignmentId));
  store.writeLocalDb(db);
  return true;
}

/**
 * PRD 5.7: "Give by speciality: assign each dish to a cook by their speciality in one tap"
 */
async function autoAssignCooksBySpeciality(tenantId, fnId) {
  const [fn, menuItems, cooks, existing] = await Promise.all([
    store.getFunctionById(tenantId, fnId),
    store.getFunctionMenuItems(tenantId, fnId),
    listCooks(tenantId),
    listCookAssignments(tenantId, fnId)
  ]);
  if (!fn) throw new Error('Function not found.');
  if (!cooks.length) throw new Error('No cooks registered yet.');

  const assignedItemIds = new Set(existing.map((a) => a.menu_item_id).filter(Boolean));
  const assignedCookIds = new Set(existing.map((a) => a.cook_id));
  const portions = Math.max(Number(fn.guaranteed_guests || 0), 100);
  const toInsert = [];

  for (const item of menuItems) {
    if (assignedItemIds.has(item.id)) continue;
    const targetSpec = CATEGORY_SPECIALITY_MAP[item.category] || 'Paneer & Main Course';
    const cook =
      cooks.find((c) => c.speciality.toLowerCase() === targetSpec.toLowerCase()) ||
      cooks.find((c) => c.speciality.toLowerCase().includes(targetSpec.split(' ')[0].toLowerCase())) ||
      cooks[0];

    // If per_day, charge cook's day rate once per function on their first assigned dish
    let agreedPay = 0;
    if (!assignedCookIds.has(cook.id)) {
      agreedPay = cook.pay_basis === 'per_plate' ? Number(cook.default_rate) * portions : Number(cook.default_rate);
      assignedCookIds.add(cook.id);
    }

    toInsert.push({
      id: store.newId(),
      tenant_id: tenantId,
      function_id: fnId,
      cook_id: cook.id,
      menu_item_id: item.id,
      dish_name: item.custom_name,
      portions,
      with_material: false,
      pay_basis: cook.pay_basis,
      agreed_pay: agreedPay,
      notes: '',
      created_at: store.nowIso()
    });
  }

  if (!toInsert.length) return existing;

  if (isSupa()) {
    const { error } = await sb().from('cook_assignments').insert(toInsert);
    if (error) throw error;
  } else {
    const db = store.readLocalDb();
    db.cook_assignments.push(...toInsert);
    store.writeLocalDb(db);
  }

  return listCookAssignments(tenantId, fnId);
}

/**
 * PRD F6.10 & F11.2: Detect cook & utensil clashes across overlapping function dates
 */
function detectClashesFromData({ events, cooks, assignments, movements, utensils }) {
  const fnInfo = new Map();
  for (const ev of events) {
    if (ev.status === 'cancelled' || ev.status === 'completed') continue;
    for (const fn of ev.functions || []) {
      const dateStr = fn.function_date || ev.event_date;
      if (dateStr) {
        fnInfo.set(fn.id, { eventId: ev.id, eventTitle: ev.title, fnName: fn.name, date: dateStr });
      }
    }
  }

  const cookMap = new Map(cooks.map((c) => [c.id, c]));
  const cookByDate = new Map();
  for (const a of assignments) {
    const fi = fnInfo.get(a.function_id);
    if (!fi) continue;
    const key = `${a.cook_id}|${fi.date}`;
    if (!cookByDate.has(key)) cookByDate.set(key, new Map());
    cookByDate.get(key).set(a.function_id, fi);
  }

  const cookClashes = [];
  for (const [key, fnMap] of cookByDate.entries()) {
    if (fnMap.size > 1) {
      const [cookId, date] = key.split('|');
      cookClashes.push({
        type: 'cook',
        cookId,
        name: cookMap.get(cookId)?.name || 'Cook',
        date,
        functions: Array.from(fnMap.values())
      });
    }
  }

  const utensilStockMap = new Map(utensils.map((u) => [u.name.toLowerCase(), u.total_stock]));
  const sentByItemDate = new Map();
  for (const m of movements) {
    const fi = fnInfo.get(m.function_id);
    if (!fi) continue;
    const outstanding = Math.max(0, Number(m.sent_qty || 0) - Number(m.returned_qty || 0));
    if (!outstanding) continue;
    const key = `${m.item_name.toLowerCase()}|${fi.date}`;
    if (!sentByItemDate.has(key)) {
      sentByItemDate.set(key, { itemName: m.item_name, date: fi.date, totalSent: 0, functions: [] });
    }
    const bucket = sentByItemDate.get(key);
    bucket.totalSent += outstanding;
    bucket.functions.push(fi);
  }

  const utensilClashes = [];
  for (const entry of sentByItemDate.values()) {
    const stock = utensilStockMap.get(entry.itemName.toLowerCase());
    if ((stock !== undefined && entry.totalSent > stock) || entry.functions.length > 1) {
      utensilClashes.push({
        type: 'utensil',
        name: entry.itemName,
        date: entry.date,
        totalSent: entry.totalSent,
        availableStock: stock ?? null,
        functions: entry.functions
      });
    }
  }

  return { cookClashes, utensilClashes };
}

async function detectClashes(tenantId) {
  const [events, cooks, assignments, movements, utensils] = await Promise.all([
    store.listEvents(tenantId),
    listCooks(tenantId),
    listCookAssignments(tenantId),
    listUtensilMovements(tenantId),
    listUtensilsMaster(tenantId)
  ]);
  return detectClashesFromData({ events, cooks, assignments, movements, utensils });
}

/* ============================================================================
 * 2. STORE STOCK & GROCERY AUTO-CALCULATION (PRD 5.7, F11.1)
 * ========================================================================== */

async function listStoreItems(tenantId) {
  if (isSupa()) {
    const { data, error } = await sb().from('store_items').select('*').eq('tenant_id', tenantId).order('name', { ascending: true });
    if (error) throw error;
    return data || [];
  }
  const db = store.readLocalDb();
  return db.store_items.filter((s) => s.tenant_id === tenantId).sort((a, b) => a.name.localeCompare(b.name));
}

async function upsertStoreItem(tenantId, payload) {
  const existing = (await listStoreItems(tenantId)).find(
    (s) => s.name.toLowerCase() === String(payload.name || '').trim().toLowerCase()
  );

  if (existing) {
    const patch = {
      in_store_qty: payload.in_store_qty !== undefined ? Number(payload.in_store_qty) : existing.in_store_qty,
      default_rate: payload.default_rate !== undefined ? Number(payload.default_rate) : existing.default_rate,
      unit: payload.unit || existing.unit,
      category: payload.category || existing.category,
      name_hi: payload.name_hi !== undefined ? payload.name_hi : existing.name_hi,
      updated_at: store.nowIso()
    };
    if (isSupa()) {
      const { data, error } = await sb().from('store_items').update(patch).eq('id', existing.id).select().single();
      if (error) throw error;
      return data;
    }
    const db = store.readLocalDb();
    const target = db.store_items.find((s) => s.id === existing.id);
    Object.assign(target, patch);
    store.writeLocalDb(db);
    return target;
  }

  const record = {
    id: store.newId(),
    tenant_id: tenantId,
    name: String(payload.name || '').trim(),
    name_hi: payload.name_hi || '',
    category: payload.category || 'Dry Grocery',
    unit: payload.unit || 'kg',
    in_store_qty: Number(payload.in_store_qty || 0),
    default_rate: Number(payload.default_rate || 0),
    updated_at: store.nowIso()
  };
  if (isSupa()) {
    const { data, error } = await sb().from('store_items').insert(record).select().single();
    if (error) throw error;
    return data;
  }
  const db = store.readLocalDb();
  db.store_items.push(record);
  store.writeLocalDb(db);
  return record;
}

async function listGroceryOrders(tenantId, functionIds = null) {
  if (isSupa()) {
    let q = sb().from('grocery_orders').select('*').eq('tenant_id', tenantId);
    if (Array.isArray(functionIds) && functionIds.length) {
      q = q.in('function_id', functionIds);
    }
    const { data, error } = await q.order('category', { ascending: true }).order('item_name', { ascending: true });
    if (error) throw error;
    return data || [];
  }
  const db = store.readLocalDb();
  return db.grocery_orders.filter(
    (g) => g.tenant_id === tenantId && (!Array.isArray(functionIds) || !functionIds.length || functionIds.includes(g.function_id))
  );
}

/**
 * Auto-calculates grocery from guest count (+5% buffer) & dish recipes.
 * Reduces shared-category overlap slightly when many dishes of one kind are served (PRD 5.7).
 * Subtracts current store stock from buy quantity.
 */
async function generateFunctionGrocery(tenantId, fnId) {
  const [fn, menuItems, dishes, storeItems, assignments] = await Promise.all([
    store.getFunctionById(tenantId, fnId),
    store.getFunctionMenuItems(tenantId, fnId),
    store.listDishes(tenantId),
    listStoreItems(tenantId),
    listCookAssignments(tenantId, fnId)
  ]);
  if (!fn) throw new Error('Function not found.');

  // Skip dishes whose cook is assigned "with material" (cook supplies raw material)
  const withMaterialItemIds = new Set(assignments.filter((a) => a.with_material && a.menu_item_id).map((a) => a.menu_item_id));
  const dishMap = new Map(dishes.map((d) => [d.id, d]));
  const storeMap = new Map(storeItems.map((s) => [s.name.toLowerCase(), s]));

  // Count dishes per category to apply realistic variety reduction (e.g. 4 starters -> 0.85x each)
  const catCount = new Map();
  for (const m of menuItems) {
    catCount.set(m.category, (catCount.get(m.category) || 0) + 1);
  }

  const guests = Math.max(Number(fn.guaranteed_guests || 0), 50);
  const scaleFactor = (guests * 1.05) / 100; // +5% buffer per PRD 5.7

  const agg = new Map();

  for (const item of menuItems) {
    if (withMaterialItemIds.has(item.id)) continue;
    const dish = item.dish_id ? dishMap.get(item.dish_id) : null;
    if (!dish || !Array.isArray(dish.recipe_json)) continue;

    const sameCat = catCount.get(item.category) || 1;
    const varietyFactor = sameCat >= 4 ? 0.78 : sameCat === 3 ? 0.86 : sameCat === 2 ? 0.93 : 1;

    for (const line of dish.recipe_json) {
      const key = `${String(line.ingredient).trim().toLowerCase()}|${line.unit || 'kg'}`;
      const qtyNeeded = Number((Number(line.qty_per_100 || 0) * scaleFactor * varietyFactor).toFixed(2));
      const estRate = line.qty_per_100 ? Number(line.estimated_cost || 0) / Number(line.qty_per_100) : 0;

      if (!agg.has(key)) {
        const st = storeMap.get(String(line.ingredient).trim().toLowerCase());
        agg.set(key, {
          item_name: String(line.ingredient).trim(),
          name_hi: st?.name_hi || '',
          category: st?.category || (line.ingredient.toLowerCase().includes('spices') ? 'Spices & Dry' : 'Vegetables & Dairy'),
          unit: line.unit || 'kg',
          needed_qty: 0,
          rate: Math.round(st?.default_rate || estRate || 100),
          breakdown_json: []
        });
      }
      const bucket = agg.get(key);
      bucket.needed_qty = Number((bucket.needed_qty + qtyNeeded).toFixed(2));
      bucket.breakdown_json.push({ dish: item.custom_name, qty: qtyNeeded, unit: line.unit || 'kg' });
    }
  }

  const rows = Array.from(agg.values()).map((g) => {
    const st = storeMap.get(g.item_name.toLowerCase());
    const inStore = st ? Math.min(Number(st.in_store_qty || 0), g.needed_qty) : 0;
    const buyQty = Number(Math.max(0, g.needed_qty - inStore).toFixed(2));
    const amount = Math.round(buyQty * g.rate);
    return {
      id: store.newId(),
      tenant_id: tenantId,
      function_id: fnId,
      item_name: g.item_name,
      name_hi: g.name_hi,
      category: g.category,
      unit: g.unit,
      needed_qty: g.needed_qty,
      in_store_qty: Number(inStore.toFixed(2)),
      buy_qty: buyQty,
      rate: g.rate,
      amount,
      breakdown_json: g.breakdown_json,
      status: buyQty === 0 ? 'issued' : 'pending',
      supplier_name: '',
      bill_ref: '',
      updated_at: store.nowIso()
    };
  });

  if (isSupa()) {
    await sb().from('grocery_orders').delete().eq('tenant_id', tenantId).eq('function_id', fnId);
    if (rows.length) {
      const { error } = await sb().from('grocery_orders').insert(rows);
      if (error) throw error;
    }
  } else {
    const db = store.readLocalDb();
    db.grocery_orders = db.grocery_orders.filter((g) => !(g.tenant_id === tenantId && g.function_id === fnId));
    db.grocery_orders.push(...rows);
    store.writeLocalDb(db);
  }

  return rows;
}

async function updateGroceryOrder(tenantId, orderId, patch) {
  const allowed = {};
  for (const k of ['status', 'supplier_name', 'bill_ref', 'rate', 'in_store_qty', 'buy_qty', 'amount']) {
    if (patch[k] !== undefined) allowed[k] = patch[k];
  }
  allowed.updated_at = store.nowIso();

  if (isSupa()) {
    const { data, error } = await sb()
      .from('grocery_orders')
      .update(allowed)
      .eq('tenant_id', tenantId)
      .eq('id', orderId)
      .select()
      .single();
    if (error) throw error;
    return data;
  }
  const db = store.readLocalDb();
  const target = db.grocery_orders.find((g) => g.tenant_id === tenantId && g.id === orderId);
  if (!target) return null;
  Object.assign(target, allowed);
  store.writeLocalDb(db);
  return target;
}

/* ============================================================================
 * 3. STAFF BOOKINGS & UTENSILS (PRD 5.7, F7.9 - F7.12)
 * ========================================================================== */

async function listStaffBookings(tenantId, fnId = null) {
  if (isSupa()) {
    let q = sb().from('staff_bookings').select('*').eq('tenant_id', tenantId);
    if (fnId) q = q.eq('function_id', fnId);
    const { data, error } = await q.order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  }
  const db = store.readLocalDb();
  return db.staff_bookings.filter((s) => s.tenant_id === tenantId && (!fnId || s.function_id === fnId));
}

async function suggestStaffForFunction(tenantId, fnId) {
  const fn = await store.getFunctionById(tenantId, fnId);
  if (!fn) throw new Error('Function not found.');
  const guests = Math.max(Number(fn.guaranteed_guests || 0), 100);

  const suggestions = [
    { role_name: 'Captain', booked_count: Math.max(1, Math.ceil(guests / 150)), pay_per_head: 1400, reporting_time: '16:30' },
    { role_name: 'Waiter', booked_count: Math.max(4, Math.ceil(guests / 30)), pay_per_head: 850, reporting_time: '17:00' },
    { role_name: 'Kitchen Helper', booked_count: Math.max(2, Math.ceil(guests / 80)), pay_per_head: 750, reporting_time: '14:00' },
    { role_name: 'Utensil Washer', booked_count: Math.max(2, Math.ceil(guests / 120)), pay_per_head: 700, reporting_time: '16:00' }
  ];

  const rows = suggestions.map((s) => ({
    id: store.newId(),
    tenant_id: tenantId,
    function_id: fnId,
    role_name: s.role_name,
    supplier_agency: 'AeroSky Floor Team',
    reporting_time: s.reporting_time,
    booked_count: s.booked_count,
    came_count: s.booked_count,
    pay_per_head: s.pay_per_head,
    total_pay: s.booked_count * s.pay_per_head,
    notes: '',
    created_at: store.nowIso()
  }));

  if (isSupa()) {
    await sb().from('staff_bookings').delete().eq('tenant_id', tenantId).eq('function_id', fnId);
    const { error } = await sb().from('staff_bookings').insert(rows);
    if (error) throw error;
  } else {
    const db = store.readLocalDb();
    db.staff_bookings = db.staff_bookings.filter((s) => !(s.tenant_id === tenantId && s.function_id === fnId));
    db.staff_bookings.push(...rows);
    store.writeLocalDb(db);
  }
  return rows;
}

async function upsertStaffBooking(tenantId, fnId, payload) {
  const booked = Number(payload.booked_count || 0);
  const came = payload.came_count !== undefined ? Number(payload.came_count) : booked;
  const payPerHead = Number(payload.pay_per_head || 800);
  const totalPay = (came > 0 ? came : booked) * payPerHead;

  if (payload.id) {
    const patch = {
      role_name: payload.role_name,
      supplier_agency: payload.supplier_agency || '',
      reporting_time: payload.reporting_time || '17:00',
      booked_count: booked,
      came_count: came,
      pay_per_head: payPerHead,
      total_pay: totalPay
    };
    if (isSupa()) {
      const { data, error } = await sb().from('staff_bookings').update(patch).eq('tenant_id', tenantId).eq('id', payload.id).select().single();
      if (error) throw error;
      return data;
    }
    const db = store.readLocalDb();
    const target = db.staff_bookings.find((s) => s.tenant_id === tenantId && s.id === payload.id);
    if (target) {
      Object.assign(target, patch);
      store.writeLocalDb(db);
    }
    return target;
  }

  const record = {
    id: store.newId(),
    tenant_id: tenantId,
    function_id: fnId,
    role_name: payload.role_name || 'Waiter',
    supplier_agency: payload.supplier_agency || '',
    reporting_time: payload.reporting_time || '17:00',
    booked_count: booked,
    came_count: came,
    pay_per_head: payPerHead,
    total_pay: totalPay,
    notes: payload.notes || '',
    created_at: store.nowIso()
  };
  if (isSupa()) {
    const { data, error } = await sb().from('staff_bookings').insert(record).select().single();
    if (error) throw error;
    return data;
  }
  const db = store.readLocalDb();
  db.staff_bookings.push(record);
  store.writeLocalDb(db);
  return record;
}

async function listUtensilsMaster(tenantId) {
  if (isSupa()) {
    const { data, error } = await sb().from('utensils_master').select('*').eq('tenant_id', tenantId).order('name', { ascending: true });
    if (error) throw error;
    return data || [];
  }
  const db = store.readLocalDb();
  return db.utensils_master.filter((u) => u.tenant_id === tenantId);
}

async function listUtensilMovements(tenantId, fnId = null) {
  if (isSupa()) {
    let q = sb().from('utensil_movements').select('*').eq('tenant_id', tenantId);
    if (fnId) q = q.eq('function_id', fnId);
    const { data, error } = await q.order('item_name', { ascending: true });
    if (error) throw error;
    return data || [];
  }
  const db = store.readLocalDb();
  return db.utensil_movements.filter((u) => u.tenant_id === tenantId && (!fnId || u.function_id === fnId));
}

async function upsertUtensilMovement(tenantId, fnId, payload) {
  if (payload.id) {
    const patch = {
      sent_qty: Number(payload.sent_qty || 0),
      returned_qty: Number(payload.returned_qty || 0),
      notes: payload.notes || '',
      updated_at: store.nowIso()
    };
    if (isSupa()) {
      const { data, error } = await sb().from('utensil_movements').update(patch).eq('tenant_id', tenantId).eq('id', payload.id).select().single();
      if (error) throw error;
      return data;
    }
    const db = store.readLocalDb();
    const target = db.utensil_movements.find((u) => u.tenant_id === tenantId && u.id === payload.id);
    if (target) {
      Object.assign(target, patch);
      store.writeLocalDb(db);
    }
    return target;
  }

  const record = {
    id: store.newId(),
    tenant_id: tenantId,
    function_id: fnId,
    utensil_id: payload.utensil_id || null,
    item_name: payload.item_name,
    sent_qty: Number(payload.sent_qty || 0),
    returned_qty: Number(payload.returned_qty || 0),
    notes: payload.notes || '',
    updated_at: store.nowIso()
  };
  if (isSupa()) {
    const { data, error } = await sb().from('utensil_movements').insert(record).select().single();
    if (error) throw error;
    return data;
  }
  const db = store.readLocalDb();
  db.utensil_movements.push(record);
  store.writeLocalDb(db);
  return record;
}

/* ============================================================================
 * 4. EVENT SERVICES, TO-DOS & COSTING (PRD F6.6, F6.7, 5.8)
 * ========================================================================== */

async function listEventServices(tenantId, eventId = null) {
  if (isSupa()) {
    let q = sb().from('event_services').select('*').eq('tenant_id', tenantId);
    if (eventId) q = q.eq('event_id', eventId);
    const { data, error } = await q.order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  }
  const db = store.readLocalDb();
  return db.event_services.filter((s) => s.tenant_id === tenantId && (!eventId || s.event_id === eventId));
}

async function createEventService(tenantId, eventId, payload) {
  const record = {
    id: store.newId(),
    tenant_id: tenantId,
    event_id: eventId,
    function_id: payload.function_id || null,
    service_name: payload.service_name,
    vendor_name: payload.vendor_name || '',
    customer_price: Number(payload.customer_price || 0),
    vendor_cost: Number(payload.vendor_cost || 0),
    notes: payload.notes || '',
    created_at: store.nowIso()
  };
  if (isSupa()) {
    const { data, error } = await sb().from('event_services').insert(record).select().single();
    if (error) throw error;
    return data;
  }
  const db = store.readLocalDb();
  db.event_services.push(record);
  store.writeLocalDb(db);
  return record;
}

async function deleteEventService(tenantId, serviceId) {
  if (isSupa()) {
    await sb().from('event_services').delete().eq('tenant_id', tenantId).eq('id', serviceId);
    return true;
  }
  const db = store.readLocalDb();
  db.event_services = db.event_services.filter((s) => !(s.tenant_id === tenantId && s.id === serviceId));
  store.writeLocalDb(db);
  return true;
}

async function listEventTodos(tenantId, eventId) {
  if (isSupa()) {
    const { data, error } = await sb().from('event_todos').select('*').eq('tenant_id', tenantId).eq('event_id', eventId).order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  }
  const db = store.readLocalDb();
  return db.event_todos.filter((t) => t.tenant_id === tenantId && t.event_id === eventId);
}

async function createEventTodo(tenantId, eventId, payload) {
  const record = {
    id: store.newId(),
    tenant_id: tenantId,
    event_id: eventId,
    title: payload.title,
    is_done: false,
    due_date: payload.due_date || null,
    created_at: store.nowIso()
  };
  if (isSupa()) {
    const { data, error } = await sb().from('event_todos').insert(record).select().single();
    if (error) throw error;
    return data;
  }
  const db = store.readLocalDb();
  db.event_todos.push(record);
  store.writeLocalDb(db);
  return record;
}

async function toggleEventTodo(tenantId, todoId, isDone) {
  if (isSupa()) {
    const { data, error } = await sb().from('event_todos').update({ is_done: Boolean(isDone) }).eq('tenant_id', tenantId).eq('id', todoId).select().single();
    if (error) throw error;
    return data;
  }
  const db = store.readLocalDb();
  const t = db.event_todos.find((x) => x.tenant_id === tenantId && x.id === todoId);
  if (t) {
    t.is_done = Boolean(isDone);
    store.writeLocalDb(db);
  }
  return t;
}

async function getCostOverhead(tenantId, fnId) {
  if (isSupa()) {
    const { data } = await sb().from('cost_overheads').select('*').eq('tenant_id', tenantId).eq('function_id', fnId).maybeSingle();
    return data || { function_id: fnId, gas_water_tissue_cost: 0, other_cost: 0, target_margin_pct: 30 };
  }
  const db = store.readLocalDb();
  return db.cost_overheads.find((c) => c.tenant_id === tenantId && c.function_id === fnId) || { function_id: fnId, gas_water_tissue_cost: 0, other_cost: 0, target_margin_pct: 30 };
}

async function upsertCostOverhead(tenantId, fnId, payload) {
  const patch = {
    tenant_id: tenantId,
    function_id: fnId,
    gas_water_tissue_cost: Number(payload.gas_water_tissue_cost || 0),
    other_cost: Number(payload.other_cost || 0),
    target_margin_pct: Number(payload.target_margin_pct ?? 30),
    updated_at: store.nowIso()
  };
  if (isSupa()) {
    const { data, error } = await sb().from('cost_overheads').upsert(patch, { onConflict: 'function_id' }).select().single();
    if (error) throw error;
    return data;
  }
  const db = store.readLocalDb();
  const idx = db.cost_overheads.findIndex((c) => c.tenant_id === tenantId && c.function_id === fnId);
  if (idx === -1) {
    const created = { id: store.newId(), ...patch };
    db.cost_overheads.push(created);
    store.writeLocalDb(db);
    return created;
  }
  db.cost_overheads[idx] = { ...db.cost_overheads[idx], ...patch };
  store.writeLocalDb(db);
  return db.cost_overheads[idx];
}

/* ============================================================================
 * 5. BILLS & APPEND-ONLY LEDGER (PRD 5.9, S28 - S31, S46)
 * ========================================================================== */

async function listBills(tenantId, eventId = null) {
  if (isSupa()) {
    let q = sb().from('bills').select('*').eq('tenant_id', tenantId);
    if (eventId) q = q.eq('event_id', eventId);
    const { data, error } = await q.order('issued_at', { ascending: false });
    if (error) throw error;
    return data || [];
  }
  const db = store.readLocalDb();
  return db.bills
    .filter((b) => b.tenant_id === tenantId && (!eventId || b.event_id === eventId))
    .sort((a, b) => b.issued_at.localeCompare(a.issued_at));
}

async function createBill(tenantId, payload) {
  const existing = await listBills(tenantId);
  const seq = String(existing.length + 1).padStart(4, '0');
  const prefix = payload.bill_type === 'quotation' ? 'Q' : payload.bill_type === 'booking_slip' ? 'B' : 'INV';
  const billNo = `${prefix}-${new Date().getFullYear().toString().slice(-2)}-${seq}`;

  const guestCount = Number(payload.guest_count || 0);
  const plateRate = Number(payload.plate_rate || 0);
  const plateTotal = Math.round(guestCount * plateRate);
  const servicesTotal = Math.round(Number(payload.services_total || 0));
  const subtotal = plateTotal + servicesTotal;
  const cgstRate = Number(payload.cgst_rate ?? 2.5);
  const sgstRate = Number(payload.sgst_rate ?? 2.5);
  const cgstAmount = Math.round((subtotal * cgstRate) / 100);
  const sgstAmount = Math.round((subtotal * sgstRate) / 100);
  const grandTotal = subtotal + cgstAmount + sgstAmount;

  const record = {
    id: store.newId(),
    tenant_id: tenantId,
    event_id: payload.event_id,
    function_id: payload.function_id || null,
    bill_no: billNo,
    bill_type: payload.bill_type || 'tax_invoice',
    guest_count: guestCount,
    plate_rate: plateRate,
    plate_total: plateTotal,
    services_total: servicesTotal,
    subtotal,
    cgst_rate: cgstRate,
    sgst_rate: sgstRate,
    cgst_amount: cgstAmount,
    sgst_amount: sgstAmount,
    grand_total: grandTotal,
    status: 'issued',
    issued_at: store.nowIso()
  };

  if (isSupa()) {
    const { data, error } = await sb().from('bills').insert(record).select().single();
    if (error) throw error;
    return data;
  }
  const db = store.readLocalDb();
  db.bills.push(record);
  store.writeLocalDb(db);
  return record;
}

async function listPeriodLocks(tenantId) {
  if (isSupa()) {
    const { data, error } = await sb().from('period_locks').select('*').eq('tenant_id', tenantId).order('period_ym', { ascending: false });
    if (error) throw error;
    return data || [];
  }
  const db = store.readLocalDb();
  return db.period_locks.filter((p) => p.tenant_id === tenantId);
}

async function lockPeriod(tenantId, periodYm, userId) {
  const record = { id: store.newId(), tenant_id: tenantId, period_ym: periodYm, locked_by: userId, locked_at: store.nowIso() };
  if (isSupa()) {
    const { data, error } = await sb().from('period_locks').upsert(record, { onConflict: 'tenant_id,period_ym' }).select().single();
    if (error) throw error;
    return data;
  }
  const db = store.readLocalDb();
  if (!db.period_locks.some((p) => p.tenant_id === tenantId && p.period_ym === periodYm)) {
    db.period_locks.push(record);
    store.writeLocalDb(db);
  }
  return record;
}

async function listLedgerEntries(tenantId, eventId = null) {
  if (isSupa()) {
    let q = sb().from('ledger_entries').select('*').eq('tenant_id', tenantId);
    if (eventId) q = q.eq('event_id', eventId);
    const { data, error } = await q.order('entry_date', { ascending: false }).order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  }
  const db = store.readLocalDb();
  return db.ledger_entries
    .filter((l) => l.tenant_id === tenantId && (!eventId || l.event_id === eventId))
    .sort((a, b) => (b.entry_date || '').localeCompare(a.entry_date || '') || b.created_at.localeCompare(a.created_at));
}

async function appendLedgerEntry(tenantId, payload, userId) {
  const entryDate = payload.entry_date || new Date().toISOString().slice(0, 10);
  const periodYm = entryDate.slice(0, 7);
  const locks = await listPeriodLocks(tenantId);
  if (locks.some((l) => l.period_ym === periodYm)) {
    throw new Error(`Period ${periodYm} is locked by Accounts. Unlock or post in an open period.`);
  }

  const all = await listLedgerEntries(tenantId);
  const prefixMap = { receipt: 'R-', payment: 'P-', expense: 'E-', transfer: 'T-' };
  const prefix = prefixMap[payload.entry_type] || 'E-';
  const sameTypeCount = all.filter((e) => e.voucher_no.startsWith(prefix)).length;
  const voucherNo = `${prefix}${String(sameTypeCount + 1).padStart(4, '0')}`;

  const record = {
    id: store.newId(),
    tenant_id: tenantId,
    event_id: payload.event_id || null,
    function_id: payload.function_id || null,
    bill_id: payload.bill_id || null,
    voucher_no: voucherNo,
    entry_type: payload.entry_type,
    account_bucket: payload.payment_mode === 'Cash' ? 'cash' : payload.account_bucket || 'bank',
    to_bucket: payload.entry_type === 'transfer' ? payload.to_bucket || 'cash' : null,
    party_name: payload.party_name || '',
    payment_mode: payload.payment_mode || 'UPI',
    purpose: payload.purpose || 'Advance',
    reference_no: payload.reference_no || '',
    amount: Number(payload.amount || 0),
    entry_date: entryDate,
    is_reversal: Boolean(payload.is_reversal),
    reverses_entry_id: payload.reverses_entry_id || null,
    notes: payload.notes || '',
    created_by: userId || null,
    created_at: store.nowIso()
  };

  if (isSupa()) {
    const { data, error } = await sb().from('ledger_entries').insert(record).select().single();
    if (error) throw error;
    return data;
  }
  const db = store.readLocalDb();
  db.ledger_entries.push(record);
  store.writeLocalDb(db);
  return record;
}

/**
 * PRD S28 & S46: Cancel a receipt or voucher via an append-only reversing entry (never deletes)
 */
async function reverseLedgerEntry(tenantId, entryId, reason, userId) {
  const all = await listLedgerEntries(tenantId);
  const orig = all.find((l) => l.id === entryId);
  if (!orig) throw new Error('Ledger entry not found.');
  if (orig.is_reversal) throw new Error('Cannot reverse a reversal entry.');
  if (all.some((l) => l.reverses_entry_id === entryId)) {
    throw new Error('This voucher has already been cancelled/reversed.');
  }

  return appendLedgerEntry(
    tenantId,
    {
      event_id: orig.event_id,
      function_id: orig.function_id,
      bill_id: orig.bill_id,
      entry_type: orig.entry_type,
      account_bucket: orig.account_bucket,
      to_bucket: orig.to_bucket,
      party_name: orig.party_name,
      payment_mode: orig.payment_mode,
      purpose: `Reversal of ${orig.voucher_no}`,
      reference_no: orig.reference_no,
      amount: -Math.abs(Number(orig.amount)),
      entry_date: new Date().toISOString().slice(0, 10),
      is_reversal: true,
      reverses_entry_id: orig.id,
      notes: reason || `Cancelled ${orig.voucher_no}`
    },
    userId
  );
}

module.exports = {
  listCooks,
  createCook,
  listCookAssignments,
  assignCookToDish,
  deleteCookAssignment,
  autoAssignCooksBySpeciality,
  detectClashes,
  detectClashesFromData,
  listStoreItems,
  upsertStoreItem,
  listGroceryOrders,
  generateFunctionGrocery,
  updateGroceryOrder,
  listStaffBookings,
  suggestStaffForFunction,
  upsertStaffBooking,
  listUtensilsMaster,
  listUtensilMovements,
  upsertUtensilMovement,
  listEventServices,
  createEventService,
  deleteEventService,
  listEventTodos,
  createEventTodo,
  toggleEventTodo,
  getCostOverhead,
  upsertCostOverhead,
  listBills,
  createBill,
  listPeriodLocks,
  lockPeriod,
  listLedgerEntries,
  appendLedgerEntry,
  reverseLedgerEntry
};

