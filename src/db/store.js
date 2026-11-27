const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');
const env = require('../config/env');
const { DISHES_SEED, PACKAGES_SEED } = require('../data/dishesSeed');
const { COOKS_SEED, STORE_ITEMS_SEED, UTENSILS_SEED } = require('../data/kitchenSeed');

const DEFAULT_TENANT_ID = '00000000-0000-4000-8000-000000000001';
const LOCAL_DB_PATH = path.join(__dirname, '..', '..', 'data', 'local-db.json');

let supabase = null;
if (env.HAS_VALID_SUPABASE) {
  try {
    supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false }
    });
  } catch (err) {
    console.error('[AeroSky Config] Failed to initialize Supabase client:', err.message);
  }
}

function getBackendMode() {
  if (supabase) return 'supabase';
  if (env.ALLOW_LOCAL_DEV_STORE) return 'local-dev';
  throw new Error('Supabase credentials are not configured and local dev store is disabled.');
}

function newId() {
  return crypto.randomUUID();
}

function nowIso() {
  return new Date().toISOString();
}

/* ============================================================================
 * LOCAL DEV JSON STORE (Fallback when SUPABASE_URL is not yet configured)
 * ========================================================================== */
function createInitialLocalDb() {
  const pkgSeeds = PACKAGES_SEED.map((p) => ({
    ...p,
    tenant_id: DEFAULT_TENANT_ID,
    is_active: true,
    created_at: nowIso()
  }));

  return {
    tenants: [
      {
        id: DEFAULT_TENANT_ID,
        company_name: 'AeroSky Hospitality',
        tagline: 'Photo kheencho. Menu taiyaar. Baaki apne aap.',
        address: 'New Delhi • Delhi NCR • Rajasthan',
        reply_mobile: '9811339509',
        state: 'Delhi',
        gstin: '',
        fssai_license: '',
        sac_code: '996334',
        upi_id: '',
        bank_details: '',
        created_at: nowIso(),
        updated_at: nowIso()
      }
    ],
    staff_users: [],
    staff_sessions: [],
    customers: [],
    events: [],
    event_functions: [],
    dishes: DISHES_SEED.map((d) => ({ ...d, created_at: nowIso() })),
    dish_aliases: [],
    packages: pkgSeeds,
    function_menu_items: [],
    approval_links: [],
    customer_approvals: [],
    event_files: [],
    audit_logs: [],
    cooks: COOKS_SEED.map((c) => ({ ...c, tenant_id: DEFAULT_TENANT_ID, is_active: true, created_at: nowIso() })),
    cook_assignments: [],
    store_items: STORE_ITEMS_SEED.map((s) => ({ ...s, tenant_id: DEFAULT_TENANT_ID, updated_at: nowIso() })),
    grocery_orders: [],
    staff_bookings: [],
    utensils_master: UTENSILS_SEED.map((u) => ({ ...u, tenant_id: DEFAULT_TENANT_ID, created_at: nowIso() })),
    utensil_movements: [],
    event_services: [],
    event_todos: [],
    cost_overheads: [],
    bills: [],
    ledger_entries: [],
    period_locks: []
  };
}

function readLocalDb() {
  const dir = path.dirname(LOCAL_DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(LOCAL_DB_PATH)) {
    const init = createInitialLocalDb();
    fs.writeFileSync(LOCAL_DB_PATH, JSON.stringify(init, null, 2), 'utf8');
    return init;
  }
  const raw = fs.readFileSync(LOCAL_DB_PATH, 'utf8');
  const parsed = JSON.parse(raw);
  const defaults = createInitialLocalDb();
  let changed = false;
  for (const key of Object.keys(defaults)) {
    if (parsed[key] === undefined) {
      parsed[key] = defaults[key];
      changed = true;
    }
  }
  if (changed) writeLocalDb(parsed);
  return parsed;
}

function writeLocalDb(db) {
  const dir = path.dirname(LOCAL_DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(LOCAL_DB_PATH, JSON.stringify(db, null, 2), 'utf8');
}

/* ============================================================================
 * SUPABASE / LOCAL UNIFIED OPERATIONS
 * ========================================================================== */

async function ensureDefaultTenant() {
  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase
      .from('tenants')
      .select('*')
      .order('created_at', { ascending: true })
      .limit(1);
    if (error) throw error;
    if (data && data.length > 0) return data[0];

    const { data: created, error: insErr } = await supabase
      .from('tenants')
      .insert({
        id: DEFAULT_TENANT_ID,
        company_name: 'AeroSky Hospitality',
        tagline: 'Photo kheencho. Menu taiyaar. Baaki apne aap.',
        address: 'New Delhi • Delhi NCR • Rajasthan',
        reply_mobile: '9811339509',
        state: 'Delhi',
        sac_code: '996334'
      })
      .select()
      .single();
    if (insErr) throw insErr;
    return created;
  }

  const db = readLocalDb();
  if (!db.tenants.length) {
    const init = createInitialLocalDb();
    db.tenants = init.tenants;
    writeLocalDb(db);
  }
  return db.tenants[0];
}

async function getTenantById(tenantId) {
  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase.from('tenants').select('*').eq('id', tenantId).single();
    if (error) return null;
    return data;
  }
  const db = readLocalDb();
  return db.tenants.find((t) => t.id === tenantId) || null;
}

async function updateTenant(tenantId, patch) {
  const allowed = {};
  for (const key of ['company_name', 'tagline', 'address', 'reply_mobile', 'state', 'gstin', 'fssai_license', 'sac_code', 'upi_id', 'bank_details']) {
    if (patch[key] !== undefined) allowed[key] = patch[key];
  }
  allowed.updated_at = nowIso();

  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase.from('tenants').update(allowed).eq('id', tenantId).select().single();
    if (error) throw error;
    return data;
  }
  const db = readLocalDb();
  const idx = db.tenants.findIndex((t) => t.id === tenantId);
  if (idx === -1) return null;
  db.tenants[idx] = { ...db.tenants[idx], ...allowed };
  writeLocalDb(db);
  return db.tenants[idx];
}

/* --- Staff & Auth --- */
async function getStaffCount(tenantId) {
  if (getBackendMode() === 'supabase') {
    const { count, error } = await supabase
      .from('staff_users')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', tenantId);
    if (error) throw error;
    return count || 0;
  }
  const db = readLocalDb();
  return db.staff_users.filter((u) => u.tenant_id === tenantId).length;
}

async function listStaff(tenantId) {
  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase
      .from('staff_users')
      .select('id, tenant_id, full_name, mobile, role, must_change_pin, failed_attempts, locked_until, is_active, last_login_at, created_at')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  }
  const db = readLocalDb();
  return db.staff_users
    .filter((u) => u.tenant_id === tenantId)
    .map(({ pin_hash, ...safe }) => safe);
}

async function findStaffByMobile(tenantId, mobile) {
  const normalized = String(mobile || '').replace(/\D/g, '').slice(-10);
  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase
      .from('staff_users')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('mobile', normalized)
      .maybeSingle();
    if (error) throw error;
    return data;
  }
  const db = readLocalDb();
  return db.staff_users.find((u) => u.tenant_id === tenantId && u.mobile === normalized) || null;
}

async function findStaffById(tenantId, id) {
  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase
      .from('staff_users')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data;
  }
  const db = readLocalDb();
  return db.staff_users.find((u) => u.tenant_id === tenantId && u.id === id) || null;
}

async function createStaffUser(tenantId, user) {
  const normalizedMobile = String(user.mobile || '').replace(/\D/g, '').slice(-10);
  const record = {
    id: newId(),
    tenant_id: tenantId,
    full_name: user.full_name,
    mobile: normalizedMobile,
    role: user.role,
    pin_hash: user.pin_hash,
    must_change_pin: Boolean(user.must_change_pin),
    failed_attempts: 0,
    locked_until: null,
    is_active: true,
    last_login_at: null,
    created_at: nowIso()
  };

  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase.from('staff_users').insert(record).select().single();
    if (error) throw error;
    return data;
  }
  const db = readLocalDb();
  if (db.staff_users.some((u) => u.tenant_id === tenantId && u.mobile === normalizedMobile)) {
    throw new Error('A staff member with this mobile number already exists.');
  }
  db.staff_users.push(record);
  writeLocalDb(db);
  return record;
}

async function updateStaffUser(tenantId, userId, patch) {
  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase
      .from('staff_users')
      .update(patch)
      .eq('tenant_id', tenantId)
      .eq('id', userId)
      .select()
      .single();
    if (error) throw error;
    return data;
  }
  const db = readLocalDb();
  const idx = db.staff_users.findIndex((u) => u.tenant_id === tenantId && u.id === userId);
  if (idx === -1) return null;
  db.staff_users[idx] = { ...db.staff_users[idx], ...patch };
  writeLocalDb(db);
  return db.staff_users[idx];
}

/* --- Sessions --- */
async function createSession(tenantId, userId, tokenHash, deviceLabel, ipAddress, expiresAt) {
  const record = {
    id: newId(),
    tenant_id: tenantId,
    user_id: userId,
    token_hash: tokenHash,
    device_label: deviceLabel || 'Web Browser',
    ip_address: ipAddress || '',
    expires_at: expiresAt,
    last_active_at: nowIso(),
    revoked_at: null,
    created_at: nowIso()
  };
  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase.from('staff_sessions').insert(record).select().single();
    if (error) throw error;
    return data;
  }
  const db = readLocalDb();
  db.staff_sessions.push(record);
  writeLocalDb(db);
  return record;
}

async function getSessionById(sessionId) {
  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase.from('staff_sessions').select('*').eq('id', sessionId).maybeSingle();
    if (error) return null;
    return data;
  }
  const db = readLocalDb();
  return db.staff_sessions.find((s) => s.id === sessionId) || null;
}

async function getSessionByTokenHash(tokenHash) {
  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase
      .from('staff_sessions')
      .select('*')
      .eq('token_hash', tokenHash)
      .maybeSingle();
    if (error) return null;
    return data;
  }
  const db = readLocalDb();
  return db.staff_sessions.find((s) => s.token_hash === tokenHash) || null;
}

async function rotateSessionToken(sessionId, newTokenHash, newExpiresAt) {
  const ts = nowIso();
  if (getBackendMode() === 'supabase') {
    await supabase
      .from('staff_sessions')
      .update({ token_hash: newTokenHash, last_active_at: ts, expires_at: newExpiresAt })
      .eq('id', sessionId);
    return;
  }
  const db = readLocalDb();
  const s = db.staff_sessions.find((x) => x.id === sessionId);
  if (s) {
    s.token_hash = newTokenHash;
    s.last_active_at = ts;
    s.expires_at = newExpiresAt;
    writeLocalDb(db);
  }
}

async function touchSession(sessionId) {
  const ts = nowIso();
  if (getBackendMode() === 'supabase') {
    await supabase.from('staff_sessions').update({ last_active_at: ts }).eq('id', sessionId);
    return;
  }
  const db = readLocalDb();
  const s = db.staff_sessions.find((x) => x.id === sessionId);
  if (s) {
    s.last_active_at = ts;
    writeLocalDb(db);
  }
}

async function revokeSession(sessionId) {
  const ts = nowIso();
  if (getBackendMode() === 'supabase') {
    await supabase.from('staff_sessions').update({ revoked_at: ts }).eq('id', sessionId);
    return;
  }
  const db = readLocalDb();
  const s = db.staff_sessions.find((x) => x.id === sessionId);
  if (s) {
    s.revoked_at = ts;
    writeLocalDb(db);
  }
}

async function listActiveSessions(tenantId, userId) {
  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase
      .from('staff_sessions')
      .select('id, device_label, ip_address, last_active_at, expires_at, created_at')
      .eq('tenant_id', tenantId)
      .eq('user_id', userId)
      .is('revoked_at', null)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  }
  const db = readLocalDb();
  return db.staff_sessions
    .filter((s) => s.tenant_id === tenantId && s.user_id === userId && !s.revoked_at)
    .map(({ token_hash, ...rest }) => rest);
}

/* --- Customers & Events --- */
async function createCustomerAndEvent(tenantId, payload) {
  const refCode = `AS-${new Date().getFullYear().toString().slice(-2)}${String(Math.floor(1000 + Math.random() * 9000))}`;
  const customerRecord = {
    id: newId(),
    tenant_id: tenantId,
    name: payload.customerName,
    phone: payload.customerPhone,
    email: payload.customerEmail || '',
    notes: '',
    consent_at: payload.consent ? nowIso() : null,
    created_at: nowIso()
  };

  const eventRecord = {
    id: newId(),
    tenant_id: tenantId,
    customer_id: customerRecord.id,
    reference_code: refCode,
    title: payload.title || `${payload.customerName} — ${payload.eventType || 'Celebration'}`,
    event_type: payload.eventType || 'Grand Wedding Celebration',
    status: payload.status || 'enquiry',
    lead_source: payload.leadSource || 'website',
    venue: payload.venue || '',
    city: payload.city || '',
    map_link: payload.mapLink || '',
    event_date: payload.eventDate || null,
    manager_id: payload.managerId || null,
    notes: payload.notes || '',
    created_at: nowIso(),
    updated_at: nowIso()
  };

  const fnRecord = {
    id: newId(),
    tenant_id: tenantId,
    event_id: eventRecord.id,
    name: payload.functionName || payload.eventType || 'Main Celebration',
    function_date: payload.eventDate || null,
    start_time: payload.startTime || '19:30',
    guaranteed_guests: Number(payload.guests || 0),
    actual_guests: 0,
    package_id: payload.packageId || null,
    plate_rate: Number(payload.plateRate || 0),
    menu_status: 'draft',
    notes: payload.notes || '',
    created_at: nowIso(),
    updated_at: nowIso()
  };

  if (getBackendMode() === 'supabase') {
    const { error: cErr } = await supabase.from('customers').insert(customerRecord);
    if (cErr) throw cErr;
    const { error: eErr } = await supabase.from('events').insert(eventRecord);
    if (eErr) throw eErr;
    const { error: fErr } = await supabase.from('event_functions').insert(fnRecord);
    if (fErr) throw fErr;
  } else {
    const db = readLocalDb();
    db.customers.push(customerRecord);
    db.events.push(eventRecord);
    db.event_functions.push(fnRecord);
    writeLocalDb(db);
  }

  return { customer: customerRecord, event: eventRecord, initialFunction: fnRecord };
}

async function listEvents(tenantId, filters = {}) {
  if (getBackendMode() === 'supabase') {
    let q = supabase.from('events').select('*').eq('tenant_id', tenantId).order('event_date', { ascending: true, nullsFirst: false });
    if (filters.status && filters.status !== 'all') {
      q = q.eq('status', filters.status);
    }
    const { data: events, error } = await q;
    if (error) throw error;
    if (!events || !events.length) return [];

    const eventIds = events.map((e) => e.id);
    const customerIds = [...new Set(events.map((e) => e.customer_id))];

    const [{ data: customers }, { data: functions }, { data: menuItems }, { data: approvals }] = await Promise.all([
      supabase.from('customers').select('*').eq('tenant_id', tenantId).in('id', customerIds),
      supabase.from('event_functions').select('*').eq('tenant_id', tenantId).in('event_id', eventIds).order('function_date', { ascending: true }),
      supabase.from('function_menu_items').select('id, function_id').eq('tenant_id', tenantId),
      supabase.from('customer_approvals').select('id, function_id, status').eq('tenant_id', tenantId).eq('status', 'pending_review')
    ]);

    return hydrateEvents(events, customers || [], functions || [], menuItems || [], approvals || []);
  }

  const db = readLocalDb();
  let events = db.events.filter((e) => e.tenant_id === tenantId);
  if (filters.status && filters.status !== 'all') {
    events = events.filter((e) => e.status === filters.status);
  }
  events.sort((a, b) => (a.event_date || '9999-12-31').localeCompare(b.event_date || '9999-12-31'));

  return hydrateEvents(
    events,
    db.customers.filter((c) => c.tenant_id === tenantId),
    db.event_functions.filter((f) => f.tenant_id === tenantId),
    db.function_menu_items.filter((m) => m.tenant_id === tenantId),
    db.customer_approvals.filter((a) => a.tenant_id === tenantId && a.status === 'pending_review')
  );
}

function hydrateEvents(events, customers, functions, menuItems, pendingApprovals) {
  const custMap = new Map(customers.map((c) => [c.id, c]));
  const countByFn = new Map();
  menuItems.forEach((m) => countByFn.set(m.function_id, (countByFn.get(m.function_id) || 0) + 1));
  const pendingByFn = new Map();
  pendingApprovals.forEach((a) => pendingByFn.set(a.function_id, (pendingByFn.get(a.function_id) || 0) + 1));

  return events.map((ev) => {
    const evFns = functions
      .filter((f) => f.event_id === ev.id)
      .map((f) => ({
        ...f,
        dish_count: countByFn.get(f.id) || 0,
        pending_approval_count: pendingByFn.get(f.id) || 0
      }));
    return {
      ...ev,
      customer: custMap.get(ev.customer_id) || null,
      functions: evFns
    };
  });
}

async function getEventById(tenantId, eventId) {
  if (getBackendMode() === 'supabase') {
    const { data: ev, error } = await supabase
      .from('events')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('id', eventId)
      .maybeSingle();
    if (error) throw error;
    if (!ev) return null;

    const [{ data: customer }, { data: functions }, { data: files }] = await Promise.all([
      supabase.from('customers').select('*').eq('tenant_id', tenantId).eq('id', ev.customer_id).maybeSingle(),
      supabase.from('event_functions').select('*').eq('tenant_id', tenantId).eq('event_id', ev.id).order('created_at', { ascending: true }),
      supabase.from('event_files').select('*').eq('tenant_id', tenantId).eq('event_id', ev.id).order('created_at', { ascending: false })
    ]);

    const fnIds = (functions || []).map((f) => f.id);
    const [{ data: menuItems }, { data: approvals }, { data: links }] = fnIds.length
      ? await Promise.all([
          supabase.from('function_menu_items').select('*').eq('tenant_id', tenantId).in('function_id', fnIds).order('sort_order', { ascending: true }),
          supabase.from('customer_approvals').select('*').eq('tenant_id', tenantId).in('function_id', fnIds).order('created_at', { ascending: false }),
          supabase.from('approval_links').select('id, function_id, expires_at, revoked_at, last_accessed_at, created_at').eq('tenant_id', tenantId).in('function_id', fnIds).order('created_at', { ascending: false })
        ])
      : [{ data: [] }, { data: [] }, { data: [] }];

    return {
      ...ev,
      customer: customer || null,
      files: files || [],
      functions: (functions || []).map((f) => ({
        ...f,
        menu_items: (menuItems || []).filter((m) => m.function_id === f.id),
        customer_approvals: (approvals || []).filter((a) => a.function_id === f.id),
        active_link: (links || []).find((l) => l.function_id === f.id && !l.revoked_at && new Date(l.expires_at) > new Date()) || null
      }))
    };
  }

  const db = readLocalDb();
  const ev = db.events.find((e) => e.tenant_id === tenantId && e.id === eventId);
  if (!ev) return null;
  const customer = db.customers.find((c) => c.tenant_id === tenantId && c.id === ev.customer_id) || null;
  const files = db.event_files.filter((f) => f.tenant_id === tenantId && f.event_id === ev.id);
  const functions = db.event_functions
    .filter((f) => f.tenant_id === tenantId && f.event_id === ev.id)
    .map((f) => ({
      ...f,
      menu_items: db.function_menu_items
        .filter((m) => m.tenant_id === tenantId && m.function_id === f.id)
        .sort((a, b) => a.sort_order - b.sort_order),
      customer_approvals: db.customer_approvals
        .filter((a) => a.tenant_id === tenantId && a.function_id === f.id)
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
      active_link:
        db.approval_links
          .filter((l) => l.tenant_id === tenantId && l.function_id === f.id && !l.revoked_at && new Date(l.expires_at) > new Date())
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .map(({ token_hash, ...safe }) => safe)[0] || null
    }));

  return { ...ev, customer, files, functions };
}

async function updateEvent(tenantId, eventId, patch) {
  const allowed = {};
  for (const k of ['title', 'event_type', 'status', 'venue', 'city', 'map_link', 'event_date', 'manager_id', 'notes']) {
    if (patch[k] !== undefined) allowed[k] = patch[k];
  }
  allowed.updated_at = nowIso();

  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase
      .from('events')
      .update(allowed)
      .eq('tenant_id', tenantId)
      .eq('id', eventId)
      .select()
      .single();
    if (error) throw error;
    return data;
  }
  const db = readLocalDb();
  const idx = db.events.findIndex((e) => e.tenant_id === tenantId && e.id === eventId);
  if (idx === -1) return null;
  db.events[idx] = { ...db.events[idx], ...allowed };
  writeLocalDb(db);
  return db.events[idx];
}

/* --- Functions --- */
async function getFunctionById(tenantId, fnId) {
  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase
      .from('event_functions')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('id', fnId)
      .maybeSingle();
    if (error) throw error;
    return data;
  }
  const db = readLocalDb();
  return db.event_functions.find((f) => f.tenant_id === tenantId && f.id === fnId) || null;
}

async function createFunction(tenantId, eventId, data) {
  const record = {
    id: newId(),
    tenant_id: tenantId,
    event_id: eventId,
    name: data.name || 'New Function',
    function_date: data.function_date || null,
    start_time: data.start_time || '19:30',
    guaranteed_guests: Number(data.guaranteed_guests || 0),
    actual_guests: Number(data.actual_guests || 0),
    package_id: data.package_id || null,
    plate_rate: Number(data.plate_rate || 0),
    menu_status: 'draft',
    notes: data.notes || '',
    created_at: nowIso(),
    updated_at: nowIso()
  };

  if (getBackendMode() === 'supabase') {
    const { data: created, error } = await supabase.from('event_functions').insert(record).select().single();
    if (error) throw error;
    return created;
  }
  const db = readLocalDb();
  db.event_functions.push(record);
  writeLocalDb(db);
  return record;
}

async function updateFunction(tenantId, fnId, patch) {
  const allowed = {};
  for (const k of ['name', 'function_date', 'start_time', 'guaranteed_guests', 'actual_guests', 'package_id', 'plate_rate', 'menu_status', 'notes']) {
    if (patch[k] !== undefined) allowed[k] = patch[k];
  }
  allowed.updated_at = nowIso();

  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase
      .from('event_functions')
      .update(allowed)
      .eq('tenant_id', tenantId)
      .eq('id', fnId)
      .select()
      .single();
    if (error) throw error;
    return data;
  }
  const db = readLocalDb();
  const idx = db.event_functions.findIndex((f) => f.tenant_id === tenantId && f.id === fnId);
  if (idx === -1) return null;
  db.event_functions[idx] = { ...db.event_functions[idx], ...allowed };
  writeLocalDb(db);
  return db.event_functions[idx];
}

/* --- Dishes & Aliases --- */
async function listDishes(tenantId) {
  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase
      .from('dishes')
      .select('*')
      .or(`tenant_id.is.null,tenant_id.eq.${tenantId}`)
      .eq('is_active', true)
      .order('category', { ascending: true })
      .order('name_en', { ascending: true });
    if (error) throw error;
    return data || [];
  }
  const db = readLocalDb();
  return db.dishes.filter((d) => (d.tenant_id === null || d.tenant_id === tenantId) && d.is_active !== false);
}

async function createDish(tenantId, data) {
  const record = {
    id: newId(),
    tenant_id: tenantId,
    name_en: data.name_en,
    name_hi: data.name_hi || '',
    name_gu: data.name_gu || '',
    category: data.category || 'Others',
    is_veg: data.is_veg !== false,
    base_portion_cost: Number(data.base_portion_cost || 0),
    photo_url: data.photo_url || '',
    recipe_json: Array.isArray(data.recipe_json) ? data.recipe_json : [],
    is_active: true,
    created_at: nowIso()
  };

  if (getBackendMode() === 'supabase') {
    const { data: created, error } = await supabase.from('dishes').insert(record).select().single();
    if (error) throw error;
    return created;
  }
  const db = readLocalDb();
  db.dishes.push(record);
  writeLocalDb(db);
  return record;
}

async function updateDish(tenantId, dishId, patch) {
  const allowed = {};
  for (const k of ['name_en', 'name_hi', 'name_gu', 'category', 'is_veg', 'base_portion_cost', 'recipe_json']) {
    if (patch[k] !== undefined) allowed[k] = patch[k];
  }

  if (getBackendMode() === 'supabase') {
    // Allow tenant to clone/override a global dish or edit own dish
    const { data: existing } = await supabase.from('dishes').select('*').eq('id', dishId).maybeSingle();
    if (!existing) return null;
    if (existing.tenant_id === null) {
      // Update global in single-tenant or clone for tenant; here update if matching
      const { data, error } = await supabase.from('dishes').update(allowed).eq('id', dishId).select().single();
      if (error) throw error;
      return data;
    }
    const { data, error } = await supabase.from('dishes').update(allowed).eq('tenant_id', tenantId).eq('id', dishId).select().single();
    if (error) throw error;
    return data;
  }

  const db = readLocalDb();
  const idx = db.dishes.findIndex((d) => d.id === dishId && (d.tenant_id === null || d.tenant_id === tenantId));
  if (idx === -1) return null;
  db.dishes[idx] = { ...db.dishes[idx], ...allowed };
  writeLocalDb(db);
  return db.dishes[idx];
}

async function listDishAliases(tenantId) {
  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase.from('dish_aliases').select('*').eq('tenant_id', tenantId);
    if (error) throw error;
    return data || [];
  }
  const db = readLocalDb();
  return db.dish_aliases.filter((a) => a.tenant_id === tenantId);
}

async function upsertDishAlias(tenantId, rawTextNorm, dishId) {
  if (!rawTextNorm || !dishId) return;
  if (getBackendMode() === 'supabase') {
    await supabase
      .from('dish_aliases')
      .upsert({ tenant_id: tenantId, raw_text_norm: rawTextNorm, dish_id: dishId }, { onConflict: 'tenant_id,raw_text_norm' });
    return;
  }
  const db = readLocalDb();
  const existing = db.dish_aliases.find((a) => a.tenant_id === tenantId && a.raw_text_norm === rawTextNorm);
  if (existing) {
    existing.dish_id = dishId;
  } else {
    db.dish_aliases.push({ id: newId(), tenant_id: tenantId, raw_text_norm: rawTextNorm, dish_id: dishId, created_at: nowIso() });
  }
  writeLocalDb(db);
}

/* --- Packages --- */
async function listPackages(tenantId) {
  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase
      .from('packages')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('plate_rate', { ascending: true });
    if (error) throw error;
    return data || [];
  }
  const db = readLocalDb();
  return db.packages.filter((p) => p.tenant_id === tenantId && p.is_active !== false);
}

async function createPackage(tenantId, data) {
  const record = {
    id: newId(),
    tenant_id: tenantId,
    name: data.name,
    description: data.description || '',
    plate_rate: Number(data.plate_rate || 0),
    dish_ids: Array.isArray(data.dish_ids) ? data.dish_ids : [],
    is_active: true,
    created_at: nowIso()
  };

  if (getBackendMode() === 'supabase') {
    const { data: created, error } = await supabase.from('packages').insert(record).select().single();
    if (error) throw error;
    return created;
  }
  const db = readLocalDb();
  db.packages.push(record);
  writeLocalDb(db);
  return record;
}

/* --- Function Menu Items --- */
async function getFunctionMenuItems(tenantId, fnId) {
  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase
      .from('function_menu_items')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('function_id', fnId)
      .order('sort_order', { ascending: true });
    if (error) throw error;
    return data || [];
  }
  const db = readLocalDb();
  return db.function_menu_items
    .filter((m) => m.tenant_id === tenantId && m.function_id === fnId)
    .sort((a, b) => a.sort_order - b.sort_order);
}

async function addMenuItemsToFunction(tenantId, fnId, items) {
  const existing = await getFunctionMenuItems(tenantId, fnId);
  let nextOrder = existing.length ? Math.max(...existing.map((x) => x.sort_order || 0)) + 1 : 1;

  const existingDishIds = new Set(existing.map((x) => x.dish_id).filter(Boolean));
  const toInsert = [];

  for (const item of items) {
    if (item.dish_id && existingDishIds.has(item.dish_id)) continue;
    if (item.dish_id) existingDishIds.add(item.dish_id);
    toInsert.push({
      id: newId(),
      tenant_id: tenantId,
      function_id: fnId,
      dish_id: item.dish_id || null,
      custom_name: item.custom_name,
      name_hi: item.name_hi || '',
      name_gu: item.name_gu || '',
      category: item.category || 'Others',
      is_veg: item.is_veg !== false,
      sort_order: nextOrder++,
      portion_notes: item.portion_notes || '',
      created_at: nowIso()
    });
  }

  if (!toInsert.length) return existing;

  if (getBackendMode() === 'supabase') {
    const { error } = await supabase.from('function_menu_items').insert(toInsert);
    if (error) throw error;
  } else {
    const db = readLocalDb();
    db.function_menu_items.push(...toInsert);
    writeLocalDb(db);
  }

  return getFunctionMenuItems(tenantId, fnId);
}

async function replaceFunctionMenuItems(tenantId, fnId, items) {
  const toInsert = items.map((item, idx) => ({
    id: newId(),
    tenant_id: tenantId,
    function_id: fnId,
    dish_id: item.dish_id || null,
    custom_name: item.custom_name,
    name_hi: item.name_hi || '',
    name_gu: item.name_gu || '',
    category: item.category || 'Others',
    is_veg: item.is_veg !== false,
    sort_order: idx + 1,
    portion_notes: item.portion_notes || '',
    created_at: nowIso()
  }));

  if (getBackendMode() === 'supabase') {
    const { error: delErr } = await supabase
      .from('function_menu_items')
      .delete()
      .eq('tenant_id', tenantId)
      .eq('function_id', fnId);
    if (delErr) throw delErr;
    if (toInsert.length) {
      const { error: insErr } = await supabase.from('function_menu_items').insert(toInsert);
      if (insErr) throw insErr;
    }
    return toInsert;
  }

  const db = readLocalDb();
  db.function_menu_items = db.function_menu_items.filter((m) => !(m.tenant_id === tenantId && m.function_id === fnId));
  db.function_menu_items.push(...toInsert);
  writeLocalDb(db);
  return toInsert;
}

async function removeMenuItem(tenantId, fnId, itemId) {
  if (getBackendMode() === 'supabase') {
    const { error } = await supabase
      .from('function_menu_items')
      .delete()
      .eq('tenant_id', tenantId)
      .eq('function_id', fnId)
      .eq('id', itemId);
    if (error) throw error;
    return true;
  }
  const db = readLocalDb();
  db.function_menu_items = db.function_menu_items.filter(
    (m) => !(m.tenant_id === tenantId && m.function_id === fnId && m.id === itemId)
  );
  writeLocalDb(db);
  return true;
}

/* --- Approval Links & Customer Submissions --- */
async function revokeFunctionApprovalLinks(tenantId, fnId) {
  const ts = nowIso();
  if (getBackendMode() === 'supabase') {
    await supabase
      .from('approval_links')
      .update({ revoked_at: ts })
      .eq('tenant_id', tenantId)
      .eq('function_id', fnId)
      .is('revoked_at', null);
    return;
  }
  const db = readLocalDb();
  db.approval_links.forEach((l) => {
    if (l.tenant_id === tenantId && l.function_id === fnId && !l.revoked_at) {
      l.revoked_at = ts;
    }
  });
  writeLocalDb(db);
}

async function createApprovalLink(tenantId, fnId, tokenHash, expiresAt, createdBy) {
  await revokeFunctionApprovalLinks(tenantId, fnId);

  const record = {
    id: newId(),
    tenant_id: tenantId,
    function_id: fnId,
    token_hash: tokenHash,
    expires_at: expiresAt,
    revoked_at: null,
    created_by: createdBy || null,
    last_accessed_at: null,
    created_at: nowIso()
  };

  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase.from('approval_links').insert(record).select().single();
    if (error) throw error;
    return data;
  }
  const db = readLocalDb();
  db.approval_links.push(record);
  writeLocalDb(db);
  return record;
}

async function getApprovalContextByTokenHash(tokenHash) {
  if (getBackendMode() === 'supabase') {
    const { data: link, error } = await supabase
      .from('approval_links')
      .select('*')
      .eq('token_hash', tokenHash)
      .maybeSingle();
    if (error) throw error;
    if (!link) return null;

    await supabase.from('approval_links').update({ last_accessed_at: nowIso() }).eq('id', link.id);

    const [{ data: fn }, { data: tenant }, { data: menuItems }, { data: approvals }] = await Promise.all([
      supabase.from('event_functions').select('*').eq('id', link.function_id).maybeSingle(),
      supabase.from('tenants').select('id, company_name, tagline, reply_mobile, address').eq('id', link.tenant_id).maybeSingle(),
      supabase.from('function_menu_items').select('*').eq('function_id', link.function_id).order('sort_order', { ascending: true }),
      supabase.from('customer_approvals').select('*').eq('function_id', link.function_id).order('created_at', { ascending: false }).limit(5)
    ]);
    if (!fn) return null;
    const { data: ev } = await supabase.from('events').select('id, title, event_type, venue, city, event_date, status').eq('id', fn.event_id).maybeSingle();
    return { link, fn, event: ev, tenant, menuItems: menuItems || [], approvals: approvals || [] };
  }

  const db = readLocalDb();
  const link = db.approval_links.find((l) => l.token_hash === tokenHash);
  if (!link) return null;
  link.last_accessed_at = nowIso();
  writeLocalDb(db);

  const fn = db.event_functions.find((f) => f.id === link.function_id);
  if (!fn) return null;
  const ev = db.events.find((e) => e.id === fn.event_id);
  const tenant = db.tenants.find((t) => t.id === link.tenant_id);
  const menuItems = db.function_menu_items
    .filter((m) => m.function_id === fn.id)
    .sort((a, b) => a.sort_order - b.sort_order);
  const approvals = db.customer_approvals
    .filter((a) => a.function_id === fn.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 5);

  return { link, fn, event: ev, tenant, menuItems, approvals };
}

async function submitCustomerApproval(payload) {
  const record = {
    id: newId(),
    tenant_id: payload.tenant_id,
    approval_link_id: payload.approval_link_id,
    function_id: payload.function_id,
    action: payload.action,
    removed_item_ids: payload.removed_item_ids || [],
    added_dish_ids: payload.added_dish_ids || [],
    custom_requests: payload.custom_requests || [],
    customer_note: payload.customer_note || '',
    language: payload.language || 'en',
    status: 'pending_review',
    ip_address: payload.ip_address || '',
    user_agent: payload.user_agent || '',
    reviewed_by: null,
    reviewed_at: null,
    created_at: nowIso()
  };

  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase.from('customer_approvals').insert(record).select().single();
    if (error) throw error;
    await supabase
      .from('event_functions')
      .update({ menu_status: 'changes_requested', updated_at: nowIso() })
      .eq('id', payload.function_id);
    return data;
  }

  const db = readLocalDb();
  db.customer_approvals.push(record);
  const fn = db.event_functions.find((f) => f.id === payload.function_id);
  if (fn) {
    fn.menu_status = 'changes_requested';
    fn.updated_at = nowIso();
  }
  writeLocalDb(db);
  return record;
}

async function listCustomerApprovals(tenantId) {
  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase
      .from('customer_approvals')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  }
  const db = readLocalDb();
  return db.customer_approvals
    .filter((a) => a.tenant_id === tenantId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

async function reviewCustomerApproval(tenantId, approvalId, decision, reviewerId) {
  if (getBackendMode() === 'supabase') {
    const { data: approval, error } = await supabase
      .from('customer_approvals')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('id', approvalId)
      .maybeSingle();
    if (error) throw error;
    if (!approval) return null;

    if (decision === 'accepted') {
      // Remove requested items
      if (Array.isArray(approval.removed_item_ids) && approval.removed_item_ids.length) {
        await supabase
          .from('function_menu_items')
          .delete()
          .eq('tenant_id', tenantId)
          .eq('function_id', approval.function_id)
          .in('id', approval.removed_item_ids);
      }
      // Add requested library dishes
      if (Array.isArray(approval.added_dish_ids) && approval.added_dish_ids.length) {
        const { data: dishes } = await supabase.from('dishes').select('*').in('id', approval.added_dish_ids);
        if (dishes && dishes.length) {
          await addMenuItemsToFunction(
            tenantId,
            approval.function_id,
            dishes.map((d) => ({
              dish_id: d.id,
              custom_name: d.name_en,
              name_hi: d.name_hi,
              name_gu: d.name_gu,
              category: d.category,
              is_veg: d.is_veg
            }))
          );
        }
      }
      // Add custom dish requests if any
      if (Array.isArray(approval.custom_requests) && approval.custom_requests.length) {
        await addMenuItemsToFunction(
          tenantId,
          approval.function_id,
          approval.custom_requests.map((name) => ({
            dish_id: null,
            custom_name: String(name),
            category: 'Others',
            is_veg: true
          }))
        );
      }
    }

    const { data: updated, error: uErr } = await supabase
      .from('customer_approvals')
      .update({ status: decision, reviewed_by: reviewerId, reviewed_at: nowIso() })
      .eq('id', approvalId)
      .select()
      .single();
    if (uErr) throw uErr;

    await supabase
      .from('event_functions')
      .update({ menu_status: 'approved', updated_at: nowIso() })
      .eq('id', approval.function_id);

    return updated;
  }

  const db = readLocalDb();
  const approval = db.customer_approvals.find((a) => a.tenant_id === tenantId && a.id === approvalId);
  if (!approval) return null;

  if (decision === 'accepted') {
    const removedSet = new Set(approval.removed_item_ids || []);
    db.function_menu_items = db.function_menu_items.filter(
      (m) => !(m.tenant_id === tenantId && m.function_id === approval.function_id && removedSet.has(m.id))
    );
    writeLocalDb(db);

    const addedDishes = (approval.added_dish_ids || [])
      .map((id) => db.dishes.find((d) => d.id === id))
      .filter(Boolean)
      .map((d) => ({
        dish_id: d.id,
        custom_name: d.name_en,
        name_hi: d.name_hi,
        name_gu: d.name_gu,
        category: d.category,
        is_veg: d.is_veg
      }));
    const customItems = (approval.custom_requests || []).map((name) => ({
      dish_id: null,
      custom_name: String(name),
      category: 'Others',
      is_veg: true
    }));
    if (addedDishes.length || customItems.length) {
      await addMenuItemsToFunction(tenantId, approval.function_id, [...addedDishes, ...customItems]);
    }
  }

  const dbAfter = readLocalDb();
  const target = dbAfter.customer_approvals.find((a) => a.id === approvalId);
  target.status = decision;
  target.reviewed_by = reviewerId;
  target.reviewed_at = nowIso();
  const fn = dbAfter.event_functions.find((f) => f.id === target.function_id);
  if (fn) {
    fn.menu_status = 'approved';
    fn.updated_at = nowIso();
  }
  writeLocalDb(dbAfter);
  return target;
}

/* --- Files (Private Bucket Storage + Metadata) --- */
async function storeEventFile(tenantId, eventId, fnId, fileInfo, buffer, uploadedBy) {
  const fileId = newId();
  const safeName = fileInfo.originalname.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  const storagePath = `${tenantId}/${eventId}/${fileId}-${safeName}`;

  if (getBackendMode() === 'supabase') {
    const { error: upErr } = await supabase.storage
      .from(env.SUPABASE_STORAGE_BUCKET)
      .upload(storagePath, buffer, { contentType: fileInfo.mimetype, upsert: false });
    if (upErr) throw upErr;

    const record = {
      id: fileId,
      tenant_id: tenantId,
      event_id: eventId,
      function_id: fnId || null,
      file_name: safeName,
      mime_type: fileInfo.mimetype,
      size_bytes: buffer.length,
      storage_path: storagePath,
      source_type: fileInfo.sourceType || 'file',
      uploaded_by: uploadedBy || null,
      created_at: nowIso()
    };
    const { data, error } = await supabase.from('event_files').insert(record).select().single();
    if (error) throw error;
    return data;
  }

  const localUploadsDir = path.join(__dirname, '..', '..', 'data', 'uploads', tenantId, eventId);
  if (!fs.existsSync(localUploadsDir)) fs.mkdirSync(localUploadsDir, { recursive: true });
  fs.writeFileSync(path.join(localUploadsDir, `${fileId}-${safeName}`), buffer);

  const db = readLocalDb();
  const record = {
    id: fileId,
    tenant_id: tenantId,
    event_id: eventId,
    function_id: fnId || null,
    file_name: safeName,
    mime_type: fileInfo.mimetype,
    size_bytes: buffer.length,
    storage_path: storagePath,
    source_type: fileInfo.sourceType || 'file',
    uploaded_by: uploadedBy || null,
    created_at: nowIso()
  };
  db.event_files.push(record);
  writeLocalDb(db);
  return record;
}

async function getFileDownloadInfo(tenantId, fileId) {
  let record = null;
  if (getBackendMode() === 'supabase') {
    const { data } = await supabase
      .from('event_files')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('id', fileId)
      .maybeSingle();
    record = data;
    if (!record) return null;
    const { data: signed, error } = await supabase.storage
      .from(env.SUPABASE_STORAGE_BUCKET)
      .createSignedUrl(record.storage_path, 60);
    if (error) throw error;
    return { record, signedUrl: signed.signedUrl };
  }

  const db = readLocalDb();
  record = db.event_files.find((f) => f.tenant_id === tenantId && f.id === fileId);
  if (!record) return null;
  const localPath = path.join(__dirname, '..', '..', 'data', 'uploads', ...record.storage_path.split('/'));
  return { record, localPath };
}

/* --- Immutable Audit Log --- */
async function appendAuditLog(tenantId, actorUserId, actorRole, action, entityType, entityId, details = {}, ipAddress = '') {
  const entry = {
    id: newId(),
    tenant_id: tenantId,
    actor_user_id: actorUserId || null,
    actor_role: actorRole || 'system',
    action,
    entity_type: entityType,
    entity_id: entityId ? String(entityId) : null,
    details,
    ip_address: ipAddress || '',
    created_at: nowIso()
  };

  if (getBackendMode() === 'supabase') {
    await supabase.from('audit_logs').insert(entry);
    return entry;
  }
  const db = readLocalDb();
  db.audit_logs.unshift(entry);
  if (db.audit_logs.length > 2000) db.audit_logs.length = 2000;
  writeLocalDb(db);
  return entry;
}

async function listAuditLogs(tenantId, limit = 100) {
  if (getBackendMode() === 'supabase') {
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return data || [];
  }
  const db = readLocalDb();
  return db.audit_logs.filter((a) => a.tenant_id === tenantId).slice(0, limit);
}

module.exports = {
  DEFAULT_TENANT_ID,
  getBackendMode,
  getSupabaseClient: () => supabase,
  readLocalDb,
  writeLocalDb,
  newId,
  nowIso,
  ensureDefaultTenant,
  getTenantById,
  updateTenant,
  getStaffCount,
  listStaff,
  findStaffByMobile,
  findStaffById,
  createStaffUser,
  updateStaffUser,
  createSession,
  getSessionById,
  getSessionByTokenHash,
  rotateSessionToken,
  touchSession,
  revokeSession,
  listActiveSessions,
  createCustomerAndEvent,
  listEvents,
  getEventById,
  updateEvent,
  getFunctionById,
  createFunction,
  updateFunction,
  listDishes,
  createDish,
  updateDish,
  listDishAliases,
  upsertDishAlias,
  listPackages,
  createPackage,
  getFunctionMenuItems,
  addMenuItemsToFunction,
  replaceFunctionMenuItems,
  removeMenuItem,
  revokeFunctionApprovalLinks,
  createApprovalLink,
  getApprovalContextByTokenHash,
  submitCustomerApproval,
  listCustomerApprovals,
  reviewCustomerApproval,
  storeEventFile,
  getFileDownloadInfo,
  appendAuditLog,
  listAuditLogs
};

