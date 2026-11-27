-- Catering Desk MVP Schema for Supabase (PostgreSQL)
-- Covers PRD Sections 4, 5, 8 (Security & Tenant Isolation), and 9 (Data Model)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Tenants (Caterer Company & Settings)
CREATE TABLE IF NOT EXISTS public.tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name TEXT NOT NULL DEFAULT 'AeroSky Hospitality',
  tagline TEXT NOT NULL DEFAULT 'Photo kheencho. Menu taiyaar. Baaki apne aap.',
  address TEXT DEFAULT 'New Delhi • Delhi NCR • Rajasthan',
  reply_mobile TEXT NOT NULL DEFAULT '9811339509',
  state TEXT DEFAULT 'Delhi',
  gstin TEXT DEFAULT '',
  fssai_license TEXT DEFAULT '',
  sac_code TEXT NOT NULL DEFAULT '996334',
  upi_id TEXT DEFAULT '',
  bank_details TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Staff Users (Role-based PIN Auth + Lockout Tracking; never stores plaintext PIN)
CREATE TABLE IF NOT EXISTS public.staff_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  auth_user_id UUID UNIQUE,
  full_name TEXT NOT NULL,
  mobile TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'manager', 'kitchen', 'accounts')),
  pin_hash TEXT NOT NULL,
  must_change_pin BOOLEAN NOT NULL DEFAULT false,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, mobile)
);

-- 3. Staff Sessions (Revocable refresh tokens & device list)
CREATE TABLE IF NOT EXISTS public.staff_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.staff_users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  device_label TEXT DEFAULT 'Web Browser',
  ip_address TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Customers
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  consent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Events
CREATE TABLE IF NOT EXISTS public.events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  reference_code TEXT NOT NULL,
  title TEXT NOT NULL,
  event_type TEXT NOT NULL DEFAULT 'Grand Wedding Celebration',
  status TEXT NOT NULL DEFAULT 'enquiry' CHECK (status IN ('enquiry', 'confirmed', 'completed', 'cancelled')),
  lead_source TEXT NOT NULL DEFAULT 'website',
  venue TEXT DEFAULT '',
  city TEXT DEFAULT '',
  map_link TEXT DEFAULT '',
  event_date DATE,
  manager_id UUID REFERENCES public.staff_users(id) ON DELETE SET NULL,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, reference_code)
);

-- 6. Event Functions (Mehndi, Sangeet, Wedding, etc.)
CREATE TABLE IF NOT EXISTS public.event_functions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  function_date DATE,
  start_time TEXT DEFAULT '19:30',
  guaranteed_guests INTEGER DEFAULT 0,
  actual_guests INTEGER DEFAULT 0,
  package_id UUID,
  plate_rate NUMERIC(10, 2) DEFAULT 0,
  menu_status TEXT NOT NULL DEFAULT 'draft' CHECK (menu_status IN ('draft', 'sent', 'changes_requested', 'approved')),
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Dish Library (EN / HI / GU names, recipes scaled per 100 guests, portion cost)
CREATE TABLE IF NOT EXISTS public.dishes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  name_en TEXT NOT NULL,
  name_hi TEXT NOT NULL DEFAULT '',
  name_gu TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  is_veg BOOLEAN NOT NULL DEFAULT true,
  base_portion_cost NUMERIC(10, 2) NOT NULL DEFAULT 0,
  photo_url TEXT DEFAULT '',
  recipe_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Remembered Dish Aliases (F11.9: AI reader remembers user's previous choices)
CREATE TABLE IF NOT EXISTS public.dish_aliases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  raw_text_norm TEXT NOT NULL,
  dish_id UUID NOT NULL REFERENCES public.dishes(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, raw_text_norm)
);

-- 9. Preset Packages (Silver Veg, Gold Veg, Royal Non Veg, Hi Tea, or custom)
CREATE TABLE IF NOT EXISTS public.packages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  plate_rate NUMERIC(10, 2) NOT NULL DEFAULT 0,
  dish_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. Function Menu Items
CREATE TABLE IF NOT EXISTS public.function_menu_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  function_id UUID NOT NULL REFERENCES public.event_functions(id) ON DELETE CASCADE,
  dish_id UUID REFERENCES public.dishes(id) ON DELETE SET NULL,
  custom_name TEXT NOT NULL,
  name_hi TEXT NOT NULL DEFAULT '',
  name_gu TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  is_veg BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  portion_notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 11. Cryptographic Customer Approval Links (S12, S13)
CREATE TABLE IF NOT EXISTS public.approval_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  function_id UUID NOT NULL REFERENCES public.event_functions(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.staff_users(id) ON DELETE SET NULL,
  last_accessed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 12. Customer Approval Submissions (Never alter menu until Owner/Manager accepts)
CREATE TABLE IF NOT EXISTS public.customer_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  approval_link_id UUID NOT NULL REFERENCES public.approval_links(id) ON DELETE CASCADE,
  function_id UUID NOT NULL REFERENCES public.event_functions(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('approved', 'changes_requested')),
  removed_item_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  added_dish_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  custom_requests JSONB NOT NULL DEFAULT '[]'::jsonb,
  customer_note TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'hi', 'gu')),
  status TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review', 'accepted', 'rejected')),
  ip_address TEXT,
  user_agent TEXT,
  reviewed_by UUID REFERENCES public.staff_users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 13. Uploaded Source Files (Private bucket references only)
CREATE TABLE IF NOT EXISTS public.event_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  function_id UUID REFERENCES public.event_functions(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  storage_path TEXT NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'photo',
  uploaded_by UUID REFERENCES public.staff_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 14. Immutable Audit Log (S37, S47)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  actor_user_id UUID,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Helpful Indexes for Tenant Queries
CREATE INDEX IF NOT EXISTS idx_events_tenant_date ON public.events (tenant_id, event_date);
CREATE INDEX IF NOT EXISTS idx_functions_event ON public.event_functions (tenant_id, event_id);
CREATE INDEX IF NOT EXISTS idx_menu_items_function ON public.function_menu_items (tenant_id, function_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_dishes_category ON public.dishes (category, is_active);
CREATE INDEX IF NOT EXISTS idx_approval_links_hash ON public.approval_links (token_hash);
CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant_time ON public.audit_logs (tenant_id, created_at DESC);

