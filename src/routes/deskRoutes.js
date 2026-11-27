const fs = require('fs');
const express = require('express');
const multer = require('multer');
const QRCode = require('qrcode');
const store = require('../db/store');
const ops = require('../db/operationsStore');
const accountsRoutes = require('./accountsRoutes');
const env = require('../config/env');
const {
  ROLES,
  validatePinStrength,
  hashPin,
  sha256,
  generateApprovalToken,
  sanitizeText,
  sanitizeEventForRole,
  sanitizeDishForRole,
  sanitizeTenantForRole
} = require('../security/auth');
const { requireAuth, requireRole, requirePermission } = require('../middleware/authMiddleware');
const {
  detectFileSignature,
  extractTextFromDocument,
  extractMenuViaGemini,
  parseMenuTextAgainstLibrary,
  phoneticNormalize
} = require('../services/menuReader');
const { buildWhatsAppMenuText, buildMenuCsv, buildMenuWordDoc } = require('../services/menuExport');
const { CATEGORIES } = require('../data/dishesSeed');

const router = express.Router();
router.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 }
});

/* ============================================================================
 * 1. HOME DASHBOARD (PRD F1.2 - F1.8)
 * ========================================================================== */
router.get('/dashboard', async (req, res, next) => {
  try {
    const [events, cookAssignments, groceryOrders, staffBookings, clashes] = await Promise.all([
      store.listEvents(req.user.tenant_id),
      ops.listCookAssignments(req.user.tenant_id),
      ops.listGroceryOrders(req.user.tenant_id),
      ops.listStaffBookings(req.user.tenant_id),
      ops.detectClashes(req.user.tenant_id)
    ]);
    const todayStr = new Date().toISOString().slice(0, 10);

    // 6-day horizontal strip starting today (F1.3)
    const dayStrip = [];
    for (let i = 0; i < 6; i += 1) {
      const d = new Date();
      d.setDate(d.getDate() + i);
      const iso = d.toISOString().slice(0, 10);
      const dayEvents = events.filter(
        (e) =>
          e.event_date === iso ||
          (Array.isArray(e.functions) && e.functions.some((f) => f.function_date === iso))
      );
      dayStrip.push({
        date: iso,
        label: i === 0 ? 'Today' : d.toLocaleDateString('en-IN', { weekday: 'short' }),
        dayNum: d.getDate(),
        count: dayEvents.length
      });
    }

    const todayEvents = events
      .filter(
        (e) =>
          e.event_date === todayStr ||
          (Array.isArray(e.functions) && e.functions.some((f) => f.function_date === todayStr))
      )
      .map((e) => sanitizeEventForRole(req.user.role, e));

    const upcomingEvents = events
      .filter((e) => e.status !== 'completed' && e.status !== 'cancelled' && (!e.event_date || e.event_date >= todayStr))
      .slice(0, 10)
      .map((e) => sanitizeEventForRole(req.user.role, e));

    // Needs Attention Feed (F1.8)
    const needsAttention = [];
    const now = Date.now();
    for (const ev of events) {
      if (ev.status === 'completed' || ev.status === 'cancelled') continue;
      const evDateMs = ev.event_date ? new Date(ev.event_date).getTime() : null;
      const daysUntil = evDateMs ? Math.ceil((evDateMs - now) / (1000 * 60 * 60 * 24)) : null;

      if (ev.status === 'enquiry') {
        needsAttention.push({
          urgency: daysUntil !== null && daysUntil <= 5 ? 'high' : 'medium',
          eventId: ev.id,
          eventTitle: ev.title,
          dueLabel: daysUntil !== null ? (daysUntil <= 0 ? 'Today' : `In ${daysUntil}d`) : 'New Enquiry',
          message: 'Enquiry awaiting confirmation & package rate'
        });
      }

      for (const fn of ev.functions || []) {
        if (fn.pending_approval_count > 0) {
          needsAttention.push({
            urgency: 'high',
            eventId: ev.id,
            functionId: fn.id,
            eventTitle: `${ev.title} (${fn.name})`,
            dueLabel: 'Reply Waiting',
            message: 'Customer requested menu changes — review & accept'
          });
        } else if (fn.dish_count === 0) {
          needsAttention.push({
            urgency: daysUntil !== null && daysUntil <= 7 ? 'high' : 'medium',
            eventId: ev.id,
            functionId: fn.id,
            eventTitle: `${ev.title} (${fn.name})`,
            dueLabel: daysUntil !== null ? `In ${Math.max(0, daysUntil)}d` : 'Draft',
            message: 'No dishes added to menu yet'
          });
        } else if (fn.menu_status === 'draft') {
          needsAttention.push({
            urgency: 'medium',
            eventId: ev.id,
            functionId: fn.id,
            eventTitle: `${ev.title} (${fn.name})`,
            dueLabel: daysUntil !== null ? `In ${Math.max(0, daysUntil)}d` : 'Menu Ready',
            message: 'Menu not sent to customer on WhatsApp'
          });
        } else if (fn.menu_status === 'sent') {
          needsAttention.push({
            urgency: daysUntil !== null && daysUntil <= 3 ? 'high' : 'low',
            eventId: ev.id,
            functionId: fn.id,
            eventTitle: `${ev.title} (${fn.name})`,
            dueLabel: daysUntil !== null ? `In ${Math.max(0, daysUntil)}d` : 'Pending',
            message: 'Waiting for customer menu approval'
          });
        }

        if (ev.status === 'confirmed') {
          if (!cookAssignments.some((a) => a.function_id === fn.id) && fn.dish_count > 0) {
            needsAttention.push({
              urgency: daysUntil !== null && daysUntil <= 5 ? 'high' : 'medium',
              eventId: ev.id,
              functionId: fn.id,
              eventTitle: `${ev.title} (${fn.name})`,
              dueLabel: daysUntil !== null ? `In ${Math.max(0, daysUntil)}d` : 'Kitchen',
              message: 'No cook assigned yet'
            });
          }
          const fnGroceries = groceryOrders.filter((g) => g.function_id === fn.id);
          if (fn.dish_count > 0 && (!fnGroceries.length || fnGroceries.some((g) => g.status === 'pending' && g.buy_qty > 0))) {
            needsAttention.push({
              urgency: daysUntil !== null && daysUntil <= 3 ? 'high' : 'medium',
              eventId: ev.id,
              functionId: fn.id,
              eventTitle: `${ev.title} (${fn.name})`,
              dueLabel: daysUntil !== null ? `In ${Math.max(0, daysUntil)}d` : 'Grocery',
              message: 'Grocery not ordered yet'
            });
          }
          if (!staffBookings.some((s) => s.function_id === fn.id)) {
            needsAttention.push({
              urgency: daysUntil !== null && daysUntil <= 4 ? 'high' : 'low',
              eventId: ev.id,
              functionId: fn.id,
              eventTitle: `${ev.title} (${fn.name})`,
              dueLabel: daysUntil !== null ? `In ${Math.max(0, daysUntil)}d` : 'Staff',
              message: 'Floor staff not booked yet'
            });
          }
        }

        if (req.user.role === 'owner' || req.user.role === 'accounts') {
          if (ev.status === 'confirmed' && (!fn.plate_rate || !fn.guaranteed_guests)) {
            needsAttention.push({
              urgency: 'high',
              eventId: ev.id,
              functionId: fn.id,
              eventTitle: `${ev.title} (${fn.name})`,
              dueLabel: 'Missing Info',
              message: 'Plate rate or guaranteed guest count missing'
            });
          }
        }
      }
    }

    for (const c of clashes.cookClashes || []) {
      needsAttention.push({
        urgency: 'high',
        eventId: c.functions[0]?.eventId,
        functionId: c.functions[0]?.functionId,
        eventTitle: `${c.name} Clash (${c.date})`,
        dueLabel: 'CLASH',
        message: `Assigned to ${c.functions.length} overlapping functions on ${c.date}`
      });
    }
    for (const u of clashes.utensilClashes || []) {
      needsAttention.push({
        urgency: 'high',
        eventId: u.functions[0]?.eventId,
        functionId: u.functions[0]?.functionId,
        eventTitle: `${u.name} Clash (${u.date})`,
        dueLabel: 'CLASH',
        message: `${u.totalSent} sent across ${u.functions.length} functions (Stock: ${u.availableStock ?? '?'})`
      });
    }

    let moneySummary = null;
    if (req.user.role === 'owner' || req.user.role === 'accounts') {
      const acct = await accountsRoutes.buildAccountsSummary(req.user.tenant_id);
      moneySummary = acct.header;
    }

    const urgencyRank = { high: 0, medium: 1, low: 2 };
    needsAttention.sort((a, b) => urgencyRank[a.urgency] - urgencyRank[b.urgency]);

    res.json({
      stats: {
        totalEvents: events.length,
        enquiries: events.filter((e) => e.status === 'enquiry').length,
        confirmed: events.filter((e) => e.status === 'confirmed').length,
        pendingReplies: needsAttention.filter((n) => n.dueLabel === 'Reply Waiting').length
      },
      moneySummary,
      todayEvents,
      dayStrip,
      upcomingEvents,
      needsAttention: needsAttention.slice(0, 14)
    });
  } catch (err) {
    next(err);
  }
});

/* ============================================================================
 * 2. EVENTS & FUNCTIONS (PRD F6.1 - F6.9, F11.3, F11.4)
 * ========================================================================== */
router.get('/events', async (req, res, next) => {
  try {
    const status = sanitizeText(req.query.status || 'all', 30);
    const search = sanitizeText(req.query.q || '', 100).toLowerCase();
    let events = await store.listEvents(req.user.tenant_id, { status });

    if (search) {
      events = events.filter(
        (e) =>
          (e.title || '').toLowerCase().includes(search) ||
          (e.city || '').toLowerCase().includes(search) ||
          (e.venue || '').toLowerCase().includes(search) ||
          (e.reference_code || '').toLowerCase().includes(search) ||
          (e.customer?.name || '').toLowerCase().includes(search)
      );
    }

    res.json({
      events: events.map((e) => sanitizeEventForRole(req.user.role, e))
    });
  } catch (err) {
    next(err);
  }
});

router.post('/events', requirePermission('events', 'full'), async (req, res, next) => {
  try {
    const customerName = sanitizeText(req.body.customerName, 120);
    const customerPhone = String(req.body.customerPhone || '').replace(/\D/g, '').slice(-10);
    if (customerName.length < 2 || customerPhone.length < 10) {
      return res.status(400).json({ error: 'Customer name and 10-digit mobile number are required.' });
    }

    const status = ['enquiry', 'confirmed'].includes(req.body.status) ? req.body.status : 'enquiry';
    const guests = Number(req.body.guests || 0);
    const plateRate = Number(req.body.plateRate || 0);

    // PRD F11.3: Cannot confirm while plate rate or guest count is empty
    if (status === 'confirmed' && (guests <= 0 || plateRate <= 0)) {
      return res.status(400).json({ error: 'Cannot confirm an event without guest count and plate rate.' });
    }

    const { event, initialFunction } = await store.createCustomerAndEvent(req.user.tenant_id, {
      customerName,
      customerPhone,
      customerEmail: sanitizeText(req.body.customerEmail, 120),
      title: sanitizeText(req.body.title, 140),
      eventType: sanitizeText(req.body.eventType || 'Grand Wedding Celebration', 100),
      eventDate: /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.eventDate || '')) ? req.body.eventDate : null,
      startTime: sanitizeText(req.body.startTime || '19:30', 20),
      venue: sanitizeText(req.body.venue, 150),
      city: sanitizeText(req.body.city, 100),
      mapLink: sanitizeText(req.body.mapLink, 300),
      guests,
      plateRate,
      packageId: req.body.packageId || null,
      leadSource: sanitizeText(req.body.leadSource || 'phone', 40),
      status,
      functionName: sanitizeText(req.body.functionName || req.body.eventType || 'Main Celebration', 100),
      notes: sanitizeText(req.body.notes, 1000)
    });

    // If package was chosen, apply its dishes to initial function (F6.4)
    if (req.body.packageId) {
      await applyPackageDishes(req.user.tenant_id, initialFunction.id, req.body.packageId, false);
    }

    await store.appendAuditLog(req.user.tenant_id, req.user.id, req.user.role, 'EVENT_CREATED', 'event', event.id, { title: event.title }, req.ip);

    const fullEvent = await store.getEventById(req.user.tenant_id, event.id);
    res.status(201).json({ event: sanitizeEventForRole(req.user.role, fullEvent) });
  } catch (err) {
    next(err);
  }
});

router.get('/events/:id', async (req, res, next) => {
  try {
    const ev = await store.getEventById(req.user.tenant_id, req.params.id);
    if (!ev) return res.status(404).json({ error: 'Event not found.' });
    res.json({ event: sanitizeEventForRole(req.user.role, ev) });
  } catch (err) {
    next(err);
  }
});

router.patch('/events/:id', requirePermission('events', 'full'), async (req, res, next) => {
  try {
    const ev = await store.getEventById(req.user.tenant_id, req.params.id);
    if (!ev) return res.status(404).json({ error: 'Event not found.' });

    // PRD F11.3: Validate confirmation
    if (req.body.status === 'confirmed') {
      const hasValidFn = (ev.functions || []).some((f) => Number(f.guaranteed_guests) > 0 && Number(f.plate_rate) > 0);
      if (!hasValidFn) {
        return res.status(400).json({
          error: 'An event cannot be confirmed while plate rate or guaranteed guest count is empty.'
        });
      }
    }

    const updated = await store.updateEvent(req.user.tenant_id, ev.id, req.body);
    await store.appendAuditLog(req.user.tenant_id, req.user.id, req.user.role, 'EVENT_UPDATED', 'event', ev.id, { status: updated.status }, req.ip);
    res.json({ event: sanitizeEventForRole(req.user.role, await store.getEventById(req.user.tenant_id, ev.id)) });
  } catch (err) {
    next(err);
  }
});

router.post('/events/:id/functions', requirePermission('events', 'full'), async (req, res, next) => {
  try {
    const ev = await store.getEventById(req.user.tenant_id, req.params.id);
    if (!ev) return res.status(404).json({ error: 'Event not found.' });

    const fn = await store.createFunction(req.user.tenant_id, ev.id, {
      name: sanitizeText(req.body.name || 'New Function', 100),
      function_date: /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.function_date || '')) ? req.body.function_date : ev.event_date,
      start_time: sanitizeText(req.body.start_time || '19:30', 20),
      guaranteed_guests: Number(req.body.guaranteed_guests || 0),
      plate_rate: Number(req.body.plate_rate || 0),
      package_id: req.body.package_id || null,
      notes: sanitizeText(req.body.notes, 500)
    });

    if (req.body.package_id) {
      await applyPackageDishes(req.user.tenant_id, fn.id, req.body.package_id, false);
    }

    await store.appendAuditLog(req.user.tenant_id, req.user.id, req.user.role, 'FUNCTION_CREATED', 'event_function', fn.id, { event_id: ev.id, name: fn.name }, req.ip);
    res.status(201).json({ function: fn });
  } catch (err) {
    next(err);
  }
});

router.patch('/functions/:fnId', requirePermission('events', 'full'), async (req, res, next) => {
  try {
    const fn = await store.getFunctionById(req.user.tenant_id, req.params.fnId);
    if (!fn) return res.status(404).json({ error: 'Function not found.' });
    const updated = await store.updateFunction(req.user.tenant_id, fn.id, req.body);
    await store.appendAuditLog(req.user.tenant_id, req.user.id, req.user.role, 'FUNCTION_UPDATED', 'event_function', fn.id, {}, req.ip);
    res.json({ function: updated });
  } catch (err) {
    next(err);
  }
});

async function applyPackageDishes(tenantId, fnId, packageId, overrideRate = true) {
  const pkgs = await store.listPackages(tenantId);
  const pkg = pkgs.find((p) => p.id === packageId);
  if (!pkg) return null;

  const dishes = await store.listDishes(tenantId);
  const dishMap = new Map(dishes.map((d) => [d.id, d]));
  const items = (pkg.dish_ids || [])
    .map((id) => dishMap.get(id))
    .filter(Boolean)
    .map((d) => ({
      dish_id: d.id,
      custom_name: d.name_en,
      name_hi: d.name_hi,
      name_gu: d.name_gu,
      category: d.category,
      is_veg: d.is_veg
    }));

  await store.addMenuItemsToFunction(tenantId, fnId, items);
  if (overrideRate) {
    await store.updateFunction(tenantId, fnId, { package_id: pkg.id, plate_rate: pkg.plate_rate });
  }
  return pkg;
}

router.post('/functions/:fnId/apply-package', requirePermission('menu', 'full'), async (req, res, next) => {
  try {
    const fn = await store.getFunctionById(req.user.tenant_id, req.params.fnId);
    if (!fn) return res.status(404).json({ error: 'Function not found.' });

    const pkg = await applyPackageDishes(req.user.tenant_id, fn.id, req.body.packageId, true);
    if (!pkg) return res.status(404).json({ error: 'Package not found.' });

    if (fn.menu_status === 'approved') {
      await store.updateFunction(req.user.tenant_id, fn.id, { menu_status: 'sent' });
    }
    await store.appendAuditLog(req.user.tenant_id, req.user.id, req.user.role, 'PACKAGE_APPLIED', 'event_function', fn.id, { package: pkg.name }, req.ip);
    res.json({ ok: true, package: pkg, menu_items: await store.getFunctionMenuItems(req.user.tenant_id, fn.id) });
  } catch (err) {
    next(err);
  }
});

/* ============================================================================
 * 3. FUNCTION MENU BUILDER (PRD F3.2 - F3.4, F11.5)
 * ========================================================================== */
router.post('/functions/:fnId/menu', requirePermission('menu', 'full'), async (req, res, next) => {
  try {
    const fn = await store.getFunctionById(req.user.tenant_id, req.params.fnId);
    if (!fn) return res.status(404).json({ error: 'Function not found.' });

    const dishes = await store.listDishes(req.user.tenant_id);
    const dishMap = new Map(dishes.map((d) => [d.id, d]));

    const rawItems = Array.isArray(req.body.items) ? req.body.items : [];
    const normalizedItems = rawItems
      .map((item) => {
        if (item.dish_id && dishMap.has(item.dish_id)) {
          const d = dishMap.get(item.dish_id);
          return {
            dish_id: d.id,
            custom_name: d.name_en,
            name_hi: d.name_hi,
            name_gu: d.name_gu,
            category: d.category,
            is_veg: d.is_veg,
            portion_notes: sanitizeText(item.portion_notes, 120)
          };
        }
        const customName = sanitizeText(item.custom_name, 120);
        if (!customName) return null;
        return {
          dish_id: null,
          custom_name: customName,
          name_hi: sanitizeText(item.name_hi, 120),
          name_gu: sanitizeText(item.name_gu, 120),
          category: CATEGORIES.includes(item.category) ? item.category : 'Others',
          is_veg: item.is_veg !== false,
          portion_notes: sanitizeText(item.portion_notes, 120)
        };
      })
      .filter(Boolean);

    const updatedItems = req.body.replace
      ? await store.replaceFunctionMenuItems(req.user.tenant_id, fn.id, normalizedItems)
      : await store.addMenuItemsToFunction(req.user.tenant_id, fn.id, normalizedItems);

    // PRD F11.5: Editing an approved menu returns it to Sent
    if (fn.menu_status === 'approved') {
      await store.updateFunction(req.user.tenant_id, fn.id, { menu_status: 'sent' });
    }

    await store.appendAuditLog(
      req.user.tenant_id,
      req.user.id,
      req.user.role,
      'MENU_UPDATED',
      'event_function',
      fn.id,
      { item_count: updatedItems.length },
      req.ip
    );

    res.json({ menu_items: updatedItems });
  } catch (err) {
    next(err);
  }
});

router.delete('/functions/:fnId/menu/:itemId', requirePermission('menu', 'full'), async (req, res, next) => {
  try {
    const fn = await store.getFunctionById(req.user.tenant_id, req.params.fnId);
    if (!fn) return res.status(404).json({ error: 'Function not found.' });

    await store.removeMenuItem(req.user.tenant_id, fn.id, req.params.itemId);
    if (fn.menu_status === 'approved') {
      await store.updateFunction(req.user.tenant_id, fn.id, { menu_status: 'sent' });
    }
    res.json({ ok: true, menu_items: await store.getFunctionMenuItems(req.user.tenant_id, fn.id) });
  } catch (err) {
    next(err);
  }
});

/* ============================================================================
 * 4. CUSTOMER APPROVAL LINKS & REVIEW (PRD F4.1 - F4.9, S12 - S17)
 * ========================================================================== */
router.post('/functions/:fnId/approval-link', requirePermission('customerLinks', 'full'), async (req, res, next) => {
  try {
    const fn = await store.getFunctionById(req.user.tenant_id, req.params.fnId);
    if (!fn) return res.status(404).json({ error: 'Function not found.' });

    const ev = await store.getEventById(req.user.tenant_id, fn.event_id);
    const tenant = await store.getTenantById(req.user.tenant_id);
    const menuItems = await store.getFunctionMenuItems(req.user.tenant_id, fn.id);
    if (!menuItems.length) {
      return res.status(400).json({ error: 'Add at least one dish to the menu before sending for customer approval.' });
    }

    const rawToken = generateApprovalToken();
    const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
    await store.createApprovalLink(req.user.tenant_id, fn.id, sha256(rawToken), expiresAt, req.user.id);

    if (fn.menu_status === 'draft') {
      await store.updateFunction(req.user.tenant_id, fn.id, { menu_status: 'sent' });
    }

    const origin = `${req.protocol}://${req.get('host')}`;
    const approvalUrl = `${origin}/approve/${rawToken}`;
    const qrDataUrl = await QRCode.toDataURL(approvalUrl, { margin: 1, width: 220 });

    const lang = ['en', 'hi', 'gu'].includes(req.body.lang) ? req.body.lang : 'en';
    const custPhone = String(ev?.customer?.phone || '').replace(/\D/g, '');
    const waTarget = custPhone.length === 10 ? `91${custPhone}` : custPhone;

    const greeting =
      lang === 'hi'
        ? `नमस्ते ${ev?.customer?.name || ''},\n*${tenant.company_name}* की ओर से आपके *${fn.name}* का मेन्यू तैयार है। कृपया यहाँ देखें, बदलाव सुझाएँ या मंज़ूरी दें:\n${approvalUrl}`
        : lang === 'gu'
        ? `નમસ્તે ${ev?.customer?.name || ''},\n*${tenant.company_name}* તરફથી તમારા *${fn.name}* નું મેનુ તૈયાર છે. કૃપા કરીને અહીં જુઓ અને મંજૂરી આપો:\n${approvalUrl}`
        : `Namaste ${ev?.customer?.name || ''},\nYour menu for *${fn.name}* (${ev?.title || ''}) from *${tenant.company_name}* is ready for review. Tap below to view dishes, suggest edits, or approve:\n${approvalUrl}`;

    const whatsappUrl = waTarget
      ? `https://wa.me/${waTarget}?text=${encodeURIComponent(greeting)}`
      : `https://wa.me/?text=${encodeURIComponent(greeting)}`;

    await store.appendAuditLog(req.user.tenant_id, req.user.id, req.user.role, 'APPROVAL_LINK_CREATED', 'event_function', fn.id, { expires_at: expiresAt }, req.ip);

    res.json({
      approvalUrl,
      whatsappUrl,
      qrDataUrl,
      expiresAt
    });
  } catch (err) {
    next(err);
  }
});

router.get('/customer-approvals', requirePermission('customerLinks', 'full'), async (req, res, next) => {
  try {
    const approvals = await store.listCustomerApprovals(req.user.tenant_id);
    const events = await store.listEvents(req.user.tenant_id);
    const fnLookup = new Map();
    for (const ev of events) {
      for (const fn of ev.functions || []) {
        fnLookup.set(fn.id, { eventId: ev.id, eventTitle: ev.title, functionName: fn.name, customerName: ev.customer?.name || '' });
      }
    }

    const dishes = await store.listDishes(req.user.tenant_id);
    const dishMap = new Map(dishes.map((d) => [d.id, d.name_en]));

    const enriched = await Promise.all(
      approvals.map(async (a) => {
        const meta = fnLookup.get(a.function_id) || {};
        const menuItems = await store.getFunctionMenuItems(req.user.tenant_id, a.function_id);
        const menuMap = new Map(menuItems.map((m) => [m.id, m.custom_name]));
        return {
          ...a,
          ...meta,
          removed_names: (a.removed_item_ids || []).map((id) => menuMap.get(id) || 'Removed item'),
          added_names: (a.added_dish_ids || []).map((id) => dishMap.get(id) || 'Library dish')
        };
      })
    );

    res.json({ approvals: enriched });
  } catch (err) {
    next(err);
  }
});

router.post('/customer-approvals/:id/review', requirePermission('customerLinks', 'full'), async (req, res, next) => {
  try {
    const decision = req.body.decision === 'rejected' ? 'rejected' : 'accepted';
    const updated = await store.reviewCustomerApproval(req.user.tenant_id, req.params.id, decision, req.user.id);
    if (!updated) return res.status(404).json({ error: 'Customer submission not found.' });

    // PRD F11.5: Accepting a customer reply marks the menu approved and regenerates grocery
    if (decision === 'accepted') {
      await ops.generateFunctionGrocery(req.user.tenant_id, updated.function_id).catch(() => {});
    }

    await store.appendAuditLog(
      req.user.tenant_id,
      req.user.id,
      req.user.role,
      decision === 'accepted' ? 'CUSTOMER_CHANGES_ACCEPTED' : 'CUSTOMER_CHANGES_REJECTED',
      'customer_approval',
      updated.id,
      { function_id: updated.function_id },
      req.ip
    );

    res.json({ ok: true, approval: updated });
  } catch (err) {
    next(err);
  }
});

/* ============================================================================
 * 5. MENU EXPORTS & GUEST QR (PRD F5.1 - F5.5, F11.7)
 * ========================================================================== */
router.get('/functions/:fnId/export', async (req, res, next) => {
  try {
    const fn = await store.getFunctionById(req.user.tenant_id, req.params.fnId);
    if (!fn) return res.status(404).json({ error: 'Function not found.' });
    const ev = await store.getEventById(req.user.tenant_id, fn.event_id);
    const tenant = await store.getTenantById(req.user.tenant_id);
    const menuItems = await store.getFunctionMenuItems(req.user.tenant_id, fn.id);

    const format = req.query.format || 'whatsapp';
    const lang = ['en', 'hi', 'gu', 'en+hi'].includes(req.query.lang) ? req.query.lang : 'en';

    if (format === 'csv') {
      const csv = buildMenuCsv({ event: ev, fn, menuItems });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${ev.reference_code}-${fn.name.replace(/\W+/g, '_')}.csv"`);
      return res.send(csv);
    }

    if (format === 'word') {
      const doc = buildMenuWordDoc({ tenant, event: ev, fn, menuItems, lang });
      res.setHeader('Content-Type', 'application/msword; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${ev.reference_code}-${fn.name.replace(/\W+/g, '_')}.doc"`);
      return res.send(doc);
    }

    const text = buildWhatsAppMenuText({ tenant, event: ev, fn, menuItems, lang });
    res.json({ text, whatsappUrl: `https://wa.me/?text=${encodeURIComponent(text)}` });
  } catch (err) {
    next(err);
  }
});

/* ============================================================================
 * 6. AI MENU READER (PRD F2.1 - F2.10, F11.9, S24 - S26)
 * ========================================================================== */
router.post('/menu-reader', requirePermission('menu', 'full'), upload.single('file'), async (req, res, next) => {
  try {
    let rawText = sanitizeText(req.body.rawText || '', 12000);
    let sourceType = sanitizeText(req.body.sourceType || 'text', 20);
    let attachedFile = null;
    let visionEventMeta = {};
    let visionLines = [];

    if (req.file) {
      const sig = detectFileSignature(req.file.buffer, req.file.mimetype, req.file.originalname);
      if (!sig.valid) {
        return res.status(400).json({ error: sig.reason });
      }
      sourceType = sig.kind;

      // Attach file to event if eventId is provided (F2.9)
      if (req.body.eventId) {
        const ev = await store.getEventById(req.user.tenant_id, req.body.eventId);
        if (ev) {
          attachedFile = await store.storeEventFile(
            req.user.tenant_id,
            ev.id,
            req.body.functionId || null,
            { originalname: req.file.originalname, mimetype: sig.mime, sourceType: sig.kind },
            req.file.buffer,
            req.user.id
          );
        }
      }

      if (sig.kind === 'image' || sig.kind === 'pdf') {
        const aiResult = await extractMenuViaGemini(req.file.buffer, sig.mime);
        if (aiResult && aiResult.lines.length) {
          visionLines = aiResult.lines;
          visionEventMeta = aiResult.eventMeta || {};
          rawText = visionLines.join('\n');
        } else if (!rawText) {
          return res.json({
            requiresManualTextOrVisionKey: true,
            message:
              'Photo/PDF uploaded safely. Configure GEMINI_API_KEY in .env for automatic cloud OCR, or paste/speak the dish lines below to match immediately.',
            attachedFile,
            eventMeta: {},
            results: []
          });
        }
      } else {
        rawText = await extractTextFromDocument(req.file.buffer, sig.kind);
      }
    }

    if (!rawText) {
      return res.status(400).json({ error: 'Provide menu text, voice transcript, or upload a menu file.' });
    }

    const [dishes, aliases] = await Promise.all([
      store.listDishes(req.user.tenant_id),
      store.listDishAliases(req.user.tenant_id)
    ]);

    const parsed = parseMenuTextAgainstLibrary(rawText, dishes, aliases);
    const mergedMeta = {
      date: parsed.eventMeta.date || visionEventMeta.date || null,
      time: parsed.eventMeta.time || visionEventMeta.time || null,
      guests: parsed.eventMeta.guests || visionEventMeta.guests || null,
      plate_rate: parsed.eventMeta.plate_rate || visionEventMeta.plate_rate || null
    };

    res.json({
      sourceType,
      attachedFile,
      eventMeta: mergedMeta,
      totalLines: parsed.totalLines,
      matchedCount: parsed.matchedCount,
      results: parsed.results.map((r) => ({
        ...r,
        dish: r.dish ? sanitizeDishForRole(req.user.role, r.dish) : null,
        candidates: (r.candidates || []).map((c) => sanitizeDishForRole(req.user.role, c))
      }))
    });
  } catch (err) {
    next(err);
  }
});

router.post('/menu-aliases', requirePermission('menu', 'full'), async (req, res, next) => {
  try {
    const norm = phoneticNormalize(req.body.rawText || '');
    const dishId = sanitizeText(req.body.dishId, 64);
    if (!norm || !dishId) {
      return res.status(400).json({ error: 'rawText and dishId are required.' });
    }
    await store.upsertDishAlias(req.user.tenant_id, norm, dishId);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

/* ============================================================================
 * 7. DISH LIBRARY & PACKAGES (PRD F3.1 - F3.8, F11.10)
 * ========================================================================== */
router.get('/dishes', async (req, res, next) => {
  try {
    const dishes = await store.listDishes(req.user.tenant_id);
    res.json({
      categories: CATEGORIES,
      dishes: dishes.map((d) => sanitizeDishForRole(req.user.role, d))
    });
  } catch (err) {
    next(err);
  }
});

router.post('/dishes', requirePermission('menu', 'full'), async (req, res, next) => {
  try {
    const name_en = sanitizeText(req.body.name_en, 120);
    if (name_en.length < 2) return res.status(400).json({ error: 'Dish name is required.' });

    const dish = await store.createDish(req.user.tenant_id, {
      name_en,
      name_hi: sanitizeText(req.body.name_hi, 120),
      name_gu: sanitizeText(req.body.name_gu, 120),
      category: CATEGORIES.includes(req.body.category) ? req.body.category : 'Others',
      is_veg: req.body.is_veg !== false,
      base_portion_cost: req.user.role === 'owner' ? Number(req.body.base_portion_cost || 0) : 0,
      recipe_json: Array.isArray(req.body.recipe_json) ? req.body.recipe_json : []
    });

    await store.appendAuditLog(req.user.tenant_id, req.user.id, req.user.role, 'DISH_CREATED', 'dish', dish.id, { name_en }, req.ip);
    res.status(201).json({ dish: sanitizeDishForRole(req.user.role, dish) });
  } catch (err) {
    next(err);
  }
});

router.patch('/dishes/:id', requirePermission('menu', 'recipes'), async (req, res, next) => {
  try {
    const patch = { ...req.body };
    // Kitchen & Manager cannot edit portion costs or ingredient prices (PRD S41)
    if (req.user.role !== 'owner') {
      delete patch.base_portion_cost;
    }
    const updated = await store.updateDish(req.user.tenant_id, req.params.id, patch);
    if (!updated) return res.status(404).json({ error: 'Dish not found.' });
    res.json({ dish: sanitizeDishForRole(req.user.role, updated) });
  } catch (err) {
    next(err);
  }
});

router.get('/packages', async (req, res, next) => {
  try {
    const packages = await store.listPackages(req.user.tenant_id);
    if (req.user.role === 'kitchen') {
      return res.json({
        packages: packages.map(({ plate_rate, ...rest }) => rest)
      });
    }
    res.json({ packages });
  } catch (err) {
    next(err);
  }
});

router.post('/packages', requirePermission('menu', 'full'), async (req, res, next) => {
  try {
    const name = sanitizeText(req.body.name, 100);
    if (name.length < 2) return res.status(400).json({ error: 'Package name is required.' });
    const pkg = await store.createPackage(req.user.tenant_id, {
      name,
      description: sanitizeText(req.body.description, 300),
      plate_rate: Number(req.body.plate_rate || 0),
      dish_ids: Array.isArray(req.body.dish_ids) ? req.body.dish_ids : []
    });
    res.status(201).json({ package: pkg });
  } catch (err) {
    next(err);
  }
});

/* ============================================================================
 * 8. STAFF, SETTINGS, FILES & IMMUTABLE AUDIT LOG (PRD S10, S24, S37, S45)
 * ========================================================================== */
router.get('/staff', requireRole('owner'), async (req, res, next) => {
  try {
    res.json({ staff: await store.listStaff(req.user.tenant_id) });
  } catch (err) {
    next(err);
  }
});

router.post('/staff', requireRole('owner'), async (req, res, next) => {
  try {
    const full_name = sanitizeText(req.body.fullName, 100);
    const mobile = String(req.body.mobile || '').replace(/\D/g, '').slice(-10);
    const role = ROLES.includes(req.body.role) ? req.body.role : null;
    const pin = String(req.body.pin || '').trim();

    if (!full_name || mobile.length !== 10 || !role) {
      return res.status(400).json({ error: 'Full name, 10-digit mobile, and valid role are required.' });
    }
    const pinCheck = validatePinStrength(pin);
    if (!pinCheck.valid) {
      return res.status(400).json({ error: pinCheck.message });
    }

    const pin_hash = await hashPin(pin);
    const created = await store.createStaffUser(req.user.tenant_id, {
      full_name,
      mobile,
      role,
      pin_hash,
      must_change_pin: true
    });
    await store.appendAuditLog(req.user.tenant_id, req.user.id, req.user.role, 'STAFF_CREATED', 'staff_user', created.id, { role, mobile_tail: mobile.slice(-4) }, req.ip);

    const { pin_hash: _omitted, ...safe } = created;
    res.status(201).json({ staff: safe });
  } catch (err) {
    next(err);
  }
});

router.patch('/staff/:id', requireRole('owner'), async (req, res, next) => {
  try {
    const patch = {};
    if (typeof req.body.is_active === 'boolean') patch.is_active = req.body.is_active;
    if (req.body.unlock) {
      patch.failed_attempts = 0;
      patch.locked_until = null;
    }
    if (req.body.pin) {
      const check = validatePinStrength(req.body.pin);
      if (!check.valid) return res.status(400).json({ error: check.message });
      patch.pin_hash = await hashPin(req.body.pin);
      patch.must_change_pin = true;
    }
    const updated = await store.updateStaffUser(req.user.tenant_id, req.params.id, patch);
    if (!updated) return res.status(404).json({ error: 'Staff user not found.' });
    await store.appendAuditLog(req.user.tenant_id, req.user.id, req.user.role, 'STAFF_UPDATED', 'staff_user', updated.id, { unlocked: Boolean(req.body.unlock) }, req.ip);
    const { pin_hash: _omitted, ...safe } = updated;
    res.json({ staff: safe });
  } catch (err) {
    next(err);
  }
});

router.get('/settings', requireRole('owner'), async (req, res, next) => {
  try {
    const tenant = await store.getTenantById(req.user.tenant_id);
    res.json({ tenant: sanitizeTenantForRole(req.user.role, tenant) });
  } catch (err) {
    next(err);
  }
});

router.patch('/settings', requireRole('owner'), async (req, res, next) => {
  try {
    const updated = await store.updateTenant(req.user.tenant_id, req.body);
    await store.appendAuditLog(req.user.tenant_id, req.user.id, req.user.role, 'TENANT_SETTINGS_UPDATED', 'tenant', updated.id, {}, req.ip);
    res.json({ tenant: updated });
  } catch (err) {
    next(err);
  }
});

router.get('/audit-logs', requireRole('owner', 'accounts'), async (req, res, next) => {
  try {
    const logs = await store.listAuditLogs(req.user.tenant_id, 150);
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});

router.get('/files/:fileId', async (req, res, next) => {
  try {
    const info = await store.getFileDownloadInfo(req.user.tenant_id, req.params.fileId);
    if (!info) return res.status(404).json({ error: 'File not found.' });
    if (info.signedUrl) {
      return res.redirect(info.signedUrl);
    }
    if (info.localPath && fs.existsSync(info.localPath)) {
      res.setHeader('Content-Type', info.record.mime_type);
      res.setHeader('Content-Disposition', `inline; filename="${info.record.file_name}"`);
      return res.sendFile(info.localPath);
    }
    res.status(404).json({ error: 'File content missing.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

