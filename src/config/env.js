const crypto = require('crypto');
require('dotenv').config();

function cleanEnv(val) {
  return String(val || '')
    .trim()
    .replace(/^["']|["']$/g, '');
}

const NODE_ENV = process.env.NODE_ENV || 'development';
const IS_PROD = NODE_ENV === 'production';

// Use configured JWT_SECRET, or an ephemeral CSPRNG secret in development so no static weak key is hardcoded
const rawJwtSecret = cleanEnv(process.env.JWT_SECRET);
const JWT_SECRET =
  rawJwtSecret && rawJwtSecret !== 'change-this-to-a-64-char-random-secret-in-production'
    ? rawJwtSecret
    : crypto.randomBytes(48).toString('hex');

const SUPABASE_URL = cleanEnv(process.env.SUPABASE_URL);
const SUPABASE_ANON_KEY = cleanEnv(process.env.SUPABASE_ANON_KEY);
const SUPABASE_SERVICE_ROLE_KEY = cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY);

const HAS_PUBLISHABLE_AS_SERVICE_KEY = SUPABASE_SERVICE_ROLE_KEY.startsWith('sb_publishable_');

const HAS_VALID_SUPABASE =
  /^https?:\/\/.+/.test(SUPABASE_URL) &&
  !SUPABASE_URL.includes('your-project-ref') &&
  Boolean(SUPABASE_SERVICE_ROLE_KEY) &&
  !SUPABASE_SERVICE_ROLE_KEY.includes('your-supabase-service-role-key') &&
  !SUPABASE_SERVICE_ROLE_KEY.includes('paste-your') &&
  !HAS_PUBLISHABLE_AS_SERVICE_KEY;

if (HAS_PUBLISHABLE_AS_SERVICE_KEY) {
  console.warn(
    '[AeroSky Config] SUPABASE_SERVICE_ROLE_KEY starts with "sb_publishable_". That is a public/anon key and cannot bypass RLS. Paste your Secret key ("sb_secret_...") or legacy "service_role" JWT from Supabase Dashboard -> Project Settings -> API Keys.'
  );
}

module.exports = {
  PORT: Number(process.env.PORT || 3000),
  NODE_ENV,
  IS_PROD,
  APP_BASE_URL: (process.env.APP_BASE_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, ''),
  JWT_SECRET,
  SESSION_IDLE_MINUTES: Number(process.env.SESSION_IDLE_MINUTES || 120),
  ACCOUNT_IDLE_MINUTES: Number(process.env.ACCOUNT_IDLE_MINUTES || 60),
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY,
  SUPABASE_STORAGE_BUCKET: process.env.SUPABASE_STORAGE_BUCKET || 'event-files',
  HAS_VALID_SUPABASE,
  ALLOW_LOCAL_DEV_STORE: process.env.ALLOW_LOCAL_DEV_STORE !== 'false' && !IS_PROD,
  GEMINI_API_KEY: (process.env.GEMINI_API_KEY || '').trim(),
  GEMINI_MODEL: (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim()
};

