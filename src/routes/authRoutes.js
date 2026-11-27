const crypto = require('crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const store = require('../db/store');
const env = require('../config/env');
const {
  validatePinStrength,
  hashPin,
  verifyPin,
  sha256,
  issueAccessToken,
  sanitizeText,
  sanitizeTenantForRole,
  PERMISSIONS
} = require('../security/auth');
const { requireAuth } = require('../middleware/authMiddleware');

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts from this IP. Please try again later.' }
});

function setAuthCookies(res, accessToken, refreshToken, role) {
  const ttlMinutes =
    role === 'owner' || role === 'accounts'
      ? env.ACCOUNT_IDLE_MINUTES
      : env.SESSION_IDLE_MINUTES;

  res.cookie('cd_session', accessToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.IS_PROD,
    maxAge: ttlMinutes * 60 * 1000,
    path: '/'
  });

  if (refreshToken) {
    res.cookie('cd_refresh', refreshToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.IS_PROD,
      maxAge: 12 * 60 * 60 * 1000,
      path: '/api/auth'
    });
  }
}

/**
 * Auth status (PRD S1: NEVER exposes PINs or staff list before login)
 */
router.get('/status', async (req, res, next) => {
  try {
    const tenant = await store.ensureDefaultTenant();
    const staffCount = await store.getStaffCount(tenant.id);
    res.json({
      needsSetup: staffCount === 0,
      backendMode: store.getBackendMode(),
      companyName: tenant.company_name,
      tagline: tenant.tagline
    });
  } catch (err) {
    next(err);
  }
});

/**
 * First-Time Owner Setup (Replaces insecure demo PINs per PRD S1, S2, S44)
 */
router.post('/setup', loginLimiter, async (req, res, next) => {
  try {
    const tenant = await store.ensureDefaultTenant();
    const staffCount = await store.getStaffCount(tenant.id);
    if (staffCount > 0) {
      return res.status(409).json({ error: 'Workspace already initialized. Please sign in with your mobile number and PIN.' });
    }

    const fullName = sanitizeText(req.body.fullName, 100);
    const mobile = String(req.body.mobile || '').replace(/\D/g, '').slice(-10);
    const pin = String(req.body.pin || '').trim();
    const companyName = sanitizeText(req.body.companyName || tenant.company_name, 120);

    if (fullName.length < 2) {
      return res.status(400).json({ error: 'Please enter the owner full name.' });
    }
    if (mobile.length !== 10) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
    }
    const pinCheck = validatePinStrength(pin);
    if (!pinCheck.valid) {
      return res.status(400).json({ error: pinCheck.message });
    }

    if (companyName && companyName !== tenant.company_name) {
      await store.updateTenant(tenant.id, { company_name: companyName, reply_mobile: mobile });
    }

    const pinHash = await hashPin(pin);
    const owner = await store.createStaffUser(tenant.id, {
      full_name: fullName,
      mobile,
      role: 'owner',
      pin_hash: pinHash,
      must_change_pin: false
    });

    const refreshToken = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
    const session = await store.createSession(
      tenant.id,
      owner.id,
      sha256(refreshToken),
      sanitizeText(req.headers['user-agent'], 120),
      req.ip,
      expiresAt
    );

    const token = issueAccessToken(owner, session.id);
    setAuthCookies(res, token, refreshToken, owner.role);

    await store.appendAuditLog(tenant.id, owner.id, 'owner', 'OWNER_WORKSPACE_INITIALIZED', 'staff_user', owner.id, { mobile_tail: mobile.slice(-4) }, req.ip);

    res.status(201).json({
      ok: true,
      user: { id: owner.id, full_name: owner.full_name, role: owner.role, mobile: owner.mobile }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Staff Login (Mobile + 6+ Digit PIN, progressive lockout after 5 failures per PRD S4)
 */
router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const tenant = await store.ensureDefaultTenant();
    const mobile = String(req.body.mobile || '').replace(/\D/g, '').slice(-10);
    const pin = String(req.body.pin || '').trim();

    if (mobile.length !== 10 || !pin) {
      return res.status(400).json({ error: 'Enter your 10-digit mobile number and PIN.' });
    }

    const user = await store.findStaffByMobile(tenant.id, mobile);
    if (!user || !user.is_active) {
      return res.status(401).json({ error: 'Invalid mobile number or PIN.' });
    }

    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      const waitMins = Math.ceil((new Date(user.locked_until).getTime() - Date.now()) / 60000);
      return res.status(423).json({
        error: `Account temporarily locked after repeated failed attempts. Try again in ${waitMins} minute(s).`
      });
    }

    const valid = await verifyPin(pin, user.pin_hash);
    if (!valid) {
      const attempts = (user.failed_attempts || 0) + 1;
      const patch = { failed_attempts: attempts };
      if (attempts >= 5) {
        const lockMinutes = Math.min(60, 5 * Math.pow(2, attempts - 5));
        patch.locked_until = new Date(Date.now() + lockMinutes * 60 * 1000).toISOString();
      }
      await store.updateStaffUser(tenant.id, user.id, patch);
      await store.appendAuditLog(
        tenant.id,
        user.id,
        user.role,
        'LOGIN_FAILED',
        'staff_user',
        user.id,
        { attempts, locked: Boolean(patch.locked_until) },
        req.ip
      );
      return res.status(401).json({
        error: patch.locked_until
          ? 'Too many failed attempts. Account locked for security and owner notified in audit log.'
          : 'Invalid mobile number or PIN.'
      });
    }

    // Reset failed counter on success
    await store.updateStaffUser(tenant.id, user.id, {
      failed_attempts: 0,
      locked_until: null,
      last_login_at: new Date().toISOString()
    });

    const refreshToken = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
    const session = await store.createSession(
      tenant.id,
      user.id,
      sha256(refreshToken),
      sanitizeText(req.headers['user-agent'], 120),
      req.ip,
      expiresAt
    );

    const token = issueAccessToken(user, session.id);
    setAuthCookies(res, token, refreshToken, user.role);

    await store.appendAuditLog(tenant.id, user.id, user.role, 'LOGIN_SUCCESS', 'staff_user', user.id, {}, req.ip);

    res.json({
      ok: true,
      user: {
        id: user.id,
        full_name: user.full_name,
        role: user.role,
        mobile: user.mobile,
        must_change_pin: user.must_change_pin
      },
      permissions: PERMISSIONS[user.role]
    });
  } catch (err) {
    next(err);
  }
});

router.post('/refresh', async (req, res, next) => {
  try {
    const refreshToken = req.cookies?.cd_refresh;
    if (!refreshToken) return res.status(401).json({ error: 'Refresh token missing.' });

    const session = await store.getSessionByTokenHash(sha256(refreshToken));
    if (!session || session.revoked_at || new Date(session.expires_at) <= new Date()) {
      res.clearCookie('cd_session', { path: '/' });
      res.clearCookie('cd_refresh', { path: '/api/auth' });
      return res.status(401).json({ error: 'Session expired. Please login again.' });
    }

    const user = await store.findStaffById(session.tenant_id, session.user_id);
    if (!user || !user.is_active) {
      return res.status(401).json({ error: 'User account disabled.' });
    }

    const idleLimitMs =
      (['owner', 'accounts'].includes(user.role) ? env.ACCOUNT_IDLE_MINUTES : env.SESSION_IDLE_MINUTES) * 60 * 1000;
    const idleMs = Date.now() - new Date(session.last_active_at).getTime();
    if (idleMs > idleLimitMs) {
      await store.revokeSession(session.id);
      res.clearCookie('cd_session', { path: '/' });
      res.clearCookie('cd_refresh', { path: '/api/auth' });
      return res.status(401).json({ error: 'Session timed out due to inactivity.' });
    }

    const nextRefreshToken = crypto.randomBytes(32).toString('hex');
    const nextExpiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
    await store.rotateSessionToken(session.id, sha256(nextRefreshToken), nextExpiresAt);

    const accessToken = issueAccessToken(user, session.id);
    setAuthCookies(res, accessToken, nextRefreshToken, user.role);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', requireAuth, async (req, res, next) => {
  try {
    await store.revokeSession(req.user.sid);
    res.clearCookie('cd_session', { path: '/' });
    res.clearCookie('cd_refresh', { path: '/api/auth' });
    await store.appendAuditLog(req.user.tenant_id, req.user.id, req.user.role, 'LOGOUT', 'staff_session', req.user.sid, {}, req.ip);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const tenant = await store.getTenantById(req.user.tenant_id);
    res.json({
      user: req.user,
      permissions: PERMISSIONS[req.user.role],
      tenant: sanitizeTenantForRole(req.user.role, tenant),
      backendMode: store.getBackendMode()
    });
  } catch (err) {
    next(err);
  }
});

router.post('/change-pin', requireAuth, async (req, res, next) => {
  try {
    const currentPin = String(req.body.currentPin || '').trim();
    const newPin = String(req.body.newPin || '').trim();

    const user = await store.findStaffById(req.user.tenant_id, req.user.id);
    const matches = await verifyPin(currentPin, user.pin_hash);
    if (!matches) {
      return res.status(400).json({ error: 'Current PIN is incorrect.' });
    }

    const strength = validatePinStrength(newPin);
    if (!strength.valid) {
      return res.status(400).json({ error: strength.message });
    }

    const newHash = await hashPin(newPin);
    await store.updateStaffUser(req.user.tenant_id, req.user.id, {
      pin_hash: newHash,
      must_change_pin: false
    });
    await store.appendAuditLog(req.user.tenant_id, req.user.id, req.user.role, 'PIN_CHANGED', 'staff_user', req.user.id, {}, req.ip);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/sessions', requireAuth, async (req, res, next) => {
  try {
    const sessions = await store.listActiveSessions(req.user.tenant_id, req.user.id);
    res.json({ sessions, currentSessionId: req.user.sid });
  } catch (err) {
    next(err);
  }
});

router.delete('/sessions/:id', requireAuth, async (req, res, next) => {
  try {
    await store.revokeSession(req.params.id);
    await store.appendAuditLog(req.user.tenant_id, req.user.id, req.user.role, 'SESSION_REVOKED', 'staff_session', req.params.id, {}, req.ip);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

