const express = require('express');
const rateLimit = require('express-rate-limit');
const store = require('../db/store');
const { sha256, sanitizeText } = require('../security/auth');

const router = express.Router();

const publicEnquiryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many enquiries from this connection. Please call or WhatsApp +91 98113 39509 directly.' }
});

const customerApprovalLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please wait a moment before retrying.' }
});

router.get('/health', async (req, res) => {
  try {
    const mode = store.getBackendMode();
    res.json({ ok: true, backend: mode, timestamp: new Date().toISOString() });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

/**
 * Public AeroSky Website Enquiry -> Creates Customer + Event (status: enquiry) + Initial Function
 */
router.post('/enquiries', publicEnquiryLimiter, async (req, res, next) => {
  try {
    const name = sanitizeText(req.body.name, 120);
    const phoneRaw = sanitizeText(req.body.phone, 30);
    const phoneDigits = phoneRaw.replace(/\D/g, '');
    if (name.length < 2) {
      return res.status(400).json({ error: 'Please enter your full name.' });
    }
    if (phoneDigits.length < 10) {
      return res.status(400).json({ error: 'Please provide a valid 10-digit phone or WhatsApp number.' });
    }

    const eventType = sanitizeText(req.body.eventType || 'Grand Wedding Celebration', 100);
    const eventDate = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.eventDate || '')) ? req.body.eventDate : null;
    const city = sanitizeText(req.body.city, 120);
    const guestRange = sanitizeText(req.body.guestRange, 60);
    const notes = sanitizeText(req.body.notes, 1200);

    // Parse approximate guest count from dropdown string (e.g. "600 – 1,200 Guests" -> 600)
    const guestMatch = guestRange.replace(/,/g, '').match(/\d+/);
    const estimatedGuests = guestMatch ? Number(guestMatch[0]) : 0;

    const tenant = await store.ensureDefaultTenant();
    const { event, initialFunction } = await store.createCustomerAndEvent(tenant.id, {
      customerName: name,
      customerPhone: phoneDigits.slice(-10),
      eventType,
      eventDate,
      city,
      guests: estimatedGuests,
      leadSource: 'website',
      status: 'enquiry',
      notes: [guestRange ? `Scale: ${guestRange}` : '', notes].filter(Boolean).join('\n'),
      consent: true
    });

    await store.appendAuditLog(
      tenant.id,
      null,
      'public_web',
      'ENQUIRY_CREATED',
      'event',
      event.id,
      { reference_code: event.reference_code, event_type: eventType, city },
      req.ip
    );

    res.status(201).json({
      ok: true,
      referenceCode: event.reference_code,
      eventId: event.id,
      functionId: initialFunction.id,
      message: 'Enquiry saved with AeroSky Concierge.'
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Customer Approval Link GET (PRD S12-S16)
 * Exposes ONLY safe event details + menu (never rates, costs, margins, or other events).
 */
router.get('/approve/:token', customerApprovalLimiter, async (req, res, next) => {
  try {
    res.setHeader('Referrer-Policy', 'no-referrer');
    const token = String(req.params.token || '').trim();
    if (token.length < 16) {
      return res.status(404).json({ error: 'Invalid approval link.' });
    }

    const ctx = await store.getApprovalContextByTokenHash(sha256(token));
    if (!ctx) {
      return res.status(404).json({ error: 'This menu approval link was not found.' });
    }
    if (ctx.link.revoked_at) {
      return res.status(410).json({ error: 'This approval link has been revoked. Please ask the caterer for a fresh link.' });
    }
    if (new Date(ctx.link.expires_at) <= new Date() || ctx.event?.status === 'completed') {
      return res.status(410).json({ error: 'This approval link has expired.' });
    }

    // Safe subset of dish library for "Ask for another dish" (NO costs/recipes)
    const allDishes = await store.listDishes(ctx.tenant.id);
    const safeDishCatalog = allDishes.map((d) => ({
      id: d.id,
      name_en: d.name_en,
      name_hi: d.name_hi,
      name_gu: d.name_gu,
      category: d.category,
      is_veg: d.is_veg
    }));

    const latestApproval = ctx.approvals[0] || null;

    res.json({
      caterer: {
        company_name: ctx.tenant.company_name,
        tagline: ctx.tenant.tagline,
        reply_mobile: ctx.tenant.reply_mobile
      },
      event: {
        title: ctx.event?.title || '',
        event_type: ctx.event?.event_type || '',
        venue: ctx.event?.venue || '',
        city: ctx.event?.city || ''
      },
      function: {
        name: ctx.fn.name,
        function_date: ctx.fn.function_date || ctx.event?.event_date || null,
        start_time: ctx.fn.start_time || '',
        guaranteed_guests: ctx.fn.guaranteed_guests || 0,
        menu_status: ctx.fn.menu_status
      },
      menu_items: ctx.menuItems.map((m) => ({
        id: m.id,
        dish_id: m.dish_id,
        custom_name: m.custom_name,
        name_hi: m.name_hi,
        name_gu: m.name_gu,
        category: m.category,
        is_veg: m.is_veg
      })),
      latest_submission: latestApproval
        ? {
            action: latestApproval.action,
            status: latestApproval.status,
            created_at: latestApproval.created_at,
            customer_note: latestApproval.customer_note
          }
        : null,
      dish_catalog: safeDishCatalog
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Customer Approval Link POST (PRD F4.4-F4.9, S15-S17)
 */
router.post('/approve/:token', customerApprovalLimiter, async (req, res, next) => {
  try {
    res.setHeader('Referrer-Policy', 'no-referrer');
    const token = String(req.params.token || '').trim();
    const ctx = await store.getApprovalContextByTokenHash(sha256(token));
    if (!ctx || ctx.link.revoked_at || new Date(ctx.link.expires_at) <= new Date()) {
      return res.status(410).json({ error: 'This approval link is no longer active.' });
    }

    const removedIds = Array.isArray(req.body.removed_item_ids)
      ? req.body.removed_item_ids.map((x) => sanitizeText(x, 64)).slice(0, 100)
      : [];
    const addedDishIds = Array.isArray(req.body.added_dish_ids)
      ? req.body.added_dish_ids.map((x) => sanitizeText(x, 64)).slice(0, 50)
      : [];
    const customRequests = Array.isArray(req.body.custom_requests)
      ? req.body.custom_requests.map((x) => sanitizeText(x, 120)).filter(Boolean).slice(0, 30)
      : [];
    const customerNote = sanitizeText(req.body.customer_note, 600);
    const language = ['en', 'hi', 'gu'].includes(req.body.language) ? req.body.language : 'en';

    const hasChanges = removedIds.length > 0 || addedDishIds.length > 0 || customRequests.length > 0;
    const action = hasChanges ? 'changes_requested' : 'approved';

    const submission = await store.submitCustomerApproval({
      tenant_id: ctx.tenant.id,
      approval_link_id: ctx.link.id,
      function_id: ctx.fn.id,
      action,
      removed_item_ids: removedIds,
      added_dish_ids: addedDishIds,
      custom_requests: customRequests,
      customer_note: customerNote,
      language,
      ip_address: req.ip,
      user_agent: sanitizeText(req.headers['user-agent'], 200)
    });

    await store.appendAuditLog(
      ctx.tenant.id,
      null,
      'customer',
      'CUSTOMER_MENU_SUBMITTED',
      'event_function',
      ctx.fn.id,
      { action, removed: removedIds.length, added: addedDishIds.length + customRequests.length },
      req.ip
    );

    const replyMobile = String(ctx.tenant.reply_mobile || '9811339509').replace(/\D/g, '');
    const waPrefix = replyMobile.length === 10 ? `91${replyMobile}` : replyMobile;
    const msgLines = [
      `Namaste ${ctx.tenant.company_name},`,
      `Menu response for *${ctx.event?.title || ''}* (${ctx.fn.name}):`,
      hasChanges
        ? `Requested changes: ${removedIds.length} removed, ${addedDishIds.length + customRequests.length} added.`
        : `Menu Approved as shared!`,
      customerNote ? `Note: ${customerNote}` : null
    ].filter(Boolean);

    res.status(201).json({
      ok: true,
      submissionId: submission.id,
      action,
      whatsappUrl: `https://wa.me/${waPrefix}?text=${encodeURIComponent(msgLines.join('\n'))}`
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

