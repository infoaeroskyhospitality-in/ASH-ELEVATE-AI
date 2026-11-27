const store = require('../db/store');
const env = require('../config/env');
const { verifyAccessToken, hasPermission } = require('../security/auth');

function extractToken(req) {
  if (req.cookies && req.cookies.cd_session) {
    return req.cookies.cd_session;
  }
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return null;
}

async function requireAuth(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    let claims;
    try {
      claims = verifyAccessToken(token);
    } catch {
      return res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    }

    const session = await store.getSessionById(claims.sid);
    if (!session || session.revoked_at || new Date(session.expires_at) <= new Date()) {
      return res.status(401).json({ error: 'Session has been revoked or expired.' });
    }

    // Idle timeout enforcement (PRD S5: shorter for Owner & Accounts)
    const idleLimitMin =
      claims.role === 'owner' || claims.role === 'accounts'
        ? env.ACCOUNT_IDLE_MINUTES
        : env.SESSION_IDLE_MINUTES;
    const idleMs = Date.now() - new Date(session.last_active_at).getTime();
    if (idleMs > idleLimitMin * 60 * 1000) {
      await store.revokeSession(session.id);
      return res.status(401).json({ error: 'Session timed out due to inactivity.' });
    }

    const user = await store.findStaffById(claims.tenant_id, claims.sub);
    if (!user || !user.is_active) {
      return res.status(401).json({ error: 'Account is disabled or unavailable.' });
    }

    await store.touchSession(session.id);
    req.user = {
      id: user.id,
      tenant_id: user.tenant_id,
      role: user.role,
      full_name: user.full_name,
      mobile: user.mobile,
      must_change_pin: user.must_change_pin,
      sid: session.id
    };
    next();
  } catch (err) {
    next(err);
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission for this action.' });
    }
    next();
  };
}

function requirePermission(area, level = 'view') {
  return (req, res, next) => {
    if (!req.user || !hasPermission(req.user.role, area, level)) {
      return res.status(403).json({ error: `Permission denied for ${area}.` });
    }
    next();
  };
}

module.exports = {
  requireAuth,
  requireRole,
  requirePermission
};

