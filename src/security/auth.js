const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../config/env');

const ROLES = ['owner', 'manager', 'kitchen', 'accounts'];

// PRD S10 Permission Matrix
const PERMISSIONS = {
  owner: {
    events: 'full',
    menu: 'full',
    cost: 'full',
    accounts: 'full',
    settings: 'full',
    export: 'full',
    customerLinks: 'full',
    audit: 'full'
  },
  manager: {
    events: 'full',
    menu: 'full',
    cost: 'none',
    accounts: 'none',
    settings: 'none',
    export: 'menu_only',
    customerLinks: 'full',
    audit: 'none'
  },
  kitchen: {
    events: 'view',
    menu: 'recipes',
    cost: 'none',
    accounts: 'none',
    settings: 'none',
    export: 'none',
    customerLinks: 'none',
    audit: 'none'
  },
  accounts: {
    events: 'view',
    menu: 'view',
    cost: 'view',
    accounts: 'full',
    settings: 'none',
    export: 'limited',
    customerLinks: 'none',
    audit: 'view'
  }
};

const TRIVIAL_PINS = new Set([
  '000000', '111111', '222222', '333333', '444444',
  '555555', '666666', '777777', '888888', '999999',
  '123456', '654321', '012345', '543210', '112233',
  '121212', '101010', '000001', '123123', '456789'
]);

/**
 * PRD S2: Minimum 6 digits, rejects trivial/repeated/sequential PINs.
 */
function validatePinStrength(pin) {
  const str = String(pin || '').trim();
  if (!/^\d{6,10}$/.test(str)) {
    return { valid: false, message: 'PIN must be 6 to 10 digits.' };
  }
  if (TRIVIAL_PINS.has(str) || /^(\d)\1+$/.test(str)) {
    return { valid: false, message: 'Choose a stronger PIN (avoid repeated or sequential numbers like 111111 or 123456).' };
  }
  // Reject strictly ascending or descending digits
  let asc = true;
  let desc = true;
  for (let i = 1; i < str.length; i += 1) {
    const prev = Number(str[i - 1]);
    const curr = Number(str[i]);
    if (curr !== (prev + 1) % 10) asc = false;
    if (curr !== (prev + 9) % 10) desc = false;
  }
  if (asc || desc) {
    return { valid: false, message: 'Sequential PINs like 123456 or 654321 are not allowed.' };
  }
  return { valid: true };
}

async function hashPin(pin) {
  return bcrypt.hash(String(pin), 12);
}

async function verifyPin(pin, hash) {
  if (!pin || !hash) return false;
  return bcrypt.compare(String(pin), hash);
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

/**
 * PRD S12: Cryptographically random token >= 128 bits (256 bits here).
 */
function generateApprovalToken() {
  return crypto.randomBytes(32).toString('base64url');
}

function issueAccessToken(user, sessionId) {
  const ttlMinutes =
    user.role === 'owner' || user.role === 'accounts'
      ? env.ACCOUNT_IDLE_MINUTES
      : env.SESSION_IDLE_MINUTES;

  return jwt.sign(
    {
      sub: user.id,
      tenant_id: user.tenant_id,
      role: user.role,
      sid: sessionId,
      name: user.full_name
    },
    env.JWT_SECRET,
    { expiresIn: `${ttlMinutes}m` }
  );
}

function verifyAccessToken(token) {
  return jwt.verify(token, env.JWT_SECRET);
}

function sanitizeText(value, maxLen = 500) {
  if (value == null) return '';
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * PRD S41: Server-side field stripping by role (never rely on UI hiding alone).
 * - Kitchen: no customer phone/email, no plate_rate, no costs, no margins.
 * - Manager: no dish cost, no recipe ingredient costs, no tenant bank/UPI/GSTIN.
 */
function sanitizeEventForRole(role, eventObj) {
  if (!eventObj) return eventObj;
  const copy = JSON.parse(JSON.stringify(eventObj));

  if (role === 'kitchen') {
    if (copy.customer) {
      delete copy.customer.phone;
      delete copy.customer.email;
      delete copy.customer.notes;
    }
    if (Array.isArray(copy.functions)) {
      copy.functions = copy.functions.map((fn) => {
        delete fn.plate_rate;
        delete fn.package_id;
        return fn;
      });
    }
  }

  return copy;
}

function sanitizeDishForRole(role, dishObj) {
  if (!dishObj) return dishObj;
  const copy = JSON.parse(JSON.stringify(dishObj));

  if (role === 'kitchen' || role === 'manager') {
    delete copy.base_portion_cost;
    if (Array.isArray(copy.recipe_json)) {
      copy.recipe_json = copy.recipe_json.map((r) => {
        const line = { ...r };
        delete line.estimated_cost;
        return line;
      });
    }
  }
  return copy;
}

function sanitizeTenantForRole(role, tenantObj) {
  if (!tenantObj) return tenantObj;
  const copy = { ...tenantObj };
  if (role !== 'owner') {
    if (role !== 'accounts') {
      delete copy.gstin;
      delete copy.upi_id;
      delete copy.bank_details;
    } else {
      // Mask sensitive details for accounts (PRD S19: last 4 digits only)
      copy.gstin = maskTail(copy.gstin);
      copy.upi_id = maskTail(copy.upi_id);
      copy.bank_details = maskTail(copy.bank_details);
    }
  }
  return copy;
}

function maskTail(val) {
  if (!val) return '';
  const str = String(val);
  if (str.length <= 4) return '••••';
  return `${'•'.repeat(Math.min(8, str.length - 4))}${str.slice(-4)}`;
}

function hasPermission(role, area, level = 'view') {
  const map = PERMISSIONS[role];
  if (!map) return false;
  const actual = map[area];
  if (!actual || actual === 'none') return false;
  if (level === 'view') return true;
  if (level === 'recipes') return actual === 'full' || actual === 'recipes';
  return actual === 'full';
}

module.exports = {
  ROLES,
  PERMISSIONS,
  validatePinStrength,
  hashPin,
  verifyPin,
  sha256,
  generateApprovalToken,
  issueAccessToken,
  verifyAccessToken,
  sanitizeText,
  escapeHtml,
  sanitizeEventForRole,
  sanitizeDishForRole,
  sanitizeTenantForRole,
  hasPermission
};

