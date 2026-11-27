-- Phase 2 & Phase 3 Schema: Kitchen (Cooks, Grocery, Store, Staff, Utensils),
-- Costing, Event Services, To-Dos, GST Billing, Append-only Ledger & Period Locks.

CREATE TABLE IF NOT EXISTS public.cooks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT DEFAULT '',
  speciality TEXT NOT NULL DEFAULT 'Main Course & Paneer',
  pay_basis TEXT NOT NULL DEFAULT 'per_day' CHECK (pay_basis IN ('per_day', 'per_plate', 'per_contract')),
  default_rate NUMERIC(10, 2) NOT NULL DEFAULT 2500,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cook_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  function_id UUID NOT NULL REFERENCES public.event_functions(id) ON DELETE CASCADE,
  cook_id UUID NOT NULL REFERENCES public.cooks(id) ON DELETE CASCADE,
  menu_item_id UUID REFERENCES public.function_menu_items(id) ON DELETE SET NULL,
  dish_name TEXT NOT NULL,
  portions INTEGER NOT NULL DEFAULT 100,
  with_material BOOLEAN NOT NULL DEFAULT false,
  pay_basis TEXT NOT NULL DEFAULT 'per_day' CHECK (pay_basis IN ('per_day', 'per_plate', 'per_contract')),
  agreed_pay NUMERIC(10, 2) NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.store_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  name_hi TEXT DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Dry Grocery',
  unit TEXT NOT NULL DEFAULT 'kg',
  in_store_qty NUMERIC(10, 2) NOT NULL DEFAULT 0,
  default_rate NUMERIC(10, 2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name)
);

CREATE TABLE IF NOT EXISTS public.grocery_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  function_id UUID NOT NULL REFERENCES public.event_functions(id) ON DELETE CASCADE,
  item_name TEXT NOT NULL,
  name_hi TEXT DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Vegetables & Dairy',
  unit TEXT NOT NULL DEFAULT 'kg',
  needed_qty NUMERIC(10, 2) NOT NULL DEFAULT 0,
  in_store_qty NUMERIC(10, 2) NOT NULL DEFAULT 0,
  buy_qty NUMERIC(10, 2) NOT NULL DEFAULT 0,
  rate NUMERIC(10, 2) NOT NULL DEFAULT 0,
  amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  breakdown_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ordered', 'billed', 'issued')),
  supplier_name TEXT DEFAULT '',
  bill_ref TEXT DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.staff_bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  function_id UUID NOT NULL REFERENCES public.event_functions(id) ON DELETE CASCADE,
  role_name TEXT NOT NULL,
  supplier_agency TEXT DEFAULT '',
  reporting_time TEXT DEFAULT '17:00',
  booked_count INTEGER NOT NULL DEFAULT 0,
  came_count INTEGER NOT NULL DEFAULT 0,
  pay_per_head NUMERIC(10, 2) NOT NULL DEFAULT 800,
  total_pay NUMERIC(12, 2) NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.utensils_master (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Cooking & Chafing',
  total_stock INTEGER NOT NULL DEFAULT 20,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name)
);

CREATE TABLE IF NOT EXISTS public.utensil_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  function_id UUID NOT NULL REFERENCES public.event_functions(id) ON DELETE CASCADE,
  utensil_id UUID REFERENCES public.utensils_master(id) ON DELETE SET NULL,
  item_name TEXT NOT NULL,
  sent_qty INTEGER NOT NULL DEFAULT 0,
  returned_qty INTEGER NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.event_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  function_id UUID REFERENCES public.event_functions(id) ON DELETE SET NULL,
  service_name TEXT NOT NULL,
  vendor_name TEXT DEFAULT '',
  customer_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  vendor_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.event_todos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  is_done BOOLEAN NOT NULL DEFAULT false,
  due_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cost_overheads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  function_id UUID NOT NULL UNIQUE REFERENCES public.event_functions(id) ON DELETE CASCADE,
  gas_water_tissue_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
  other_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
  target_margin_pct NUMERIC(5, 2) NOT NULL DEFAULT 30,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  function_id UUID REFERENCES public.event_functions(id) ON DELETE SET NULL,
  bill_no TEXT NOT NULL,
  bill_type TEXT NOT NULL DEFAULT 'tax_invoice' CHECK (bill_type IN ('quotation', 'booking_slip', 'tax_invoice')),
  guest_count INTEGER NOT NULL DEFAULT 0,
  plate_rate NUMERIC(10, 2) NOT NULL DEFAULT 0,
  plate_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  services_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0,
  cgst_rate NUMERIC(5, 2) NOT NULL DEFAULT 2.5,
  sgst_rate NUMERIC(5, 2) NOT NULL DEFAULT 2.5,
  cgst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  sgst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('draft', 'issued', 'cancelled')),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, bill_no)
);

CREATE TABLE IF NOT EXISTS public.ledger_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  event_id UUID REFERENCES public.events(id) ON DELETE SET NULL,
  function_id UUID REFERENCES public.event_functions(id) ON DELETE SET NULL,
  bill_id UUID REFERENCES public.bills(id) ON DELETE SET NULL,
  voucher_no TEXT NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('receipt', 'payment', 'expense', 'transfer')),
  account_bucket TEXT NOT NULL DEFAULT 'bank' CHECK (account_bucket IN ('cash', 'bank')),
  to_bucket TEXT CHECK (to_bucket IS NULL OR to_bucket IN ('cash', 'bank')),
  party_name TEXT NOT NULL DEFAULT '',
  payment_mode TEXT NOT NULL DEFAULT 'UPI' CHECK (payment_mode IN ('Bank', 'UPI', 'Cheque', 'Cash')),
  purpose TEXT NOT NULL DEFAULT 'Advance',
  reference_no TEXT DEFAULT '',
  amount NUMERIC(12, 2) NOT NULL,
  entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
  is_reversal BOOLEAN NOT NULL DEFAULT false,
  reverses_entry_id UUID REFERENCES public.ledger_entries(id) ON DELETE RESTRICT,
  notes TEXT DEFAULT '',
  created_by UUID REFERENCES public.staff_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, voucher_no)
);

CREATE TABLE IF NOT EXISTS public.period_locks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  period_ym TEXT NOT NULL,
  locked_by UUID REFERENCES public.staff_users(id) ON DELETE SET NULL,
  locked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, period_ym)
);

-- Covering indexes for all foreign keys
CREATE INDEX IF NOT EXISTS idx_cooks_tenant ON public.cooks (tenant_id);
CREATE INDEX IF NOT EXISTS idx_cook_assign_tenant ON public.cook_assignments (tenant_id);
CREATE INDEX IF NOT EXISTS idx_cook_assign_fn ON public.cook_assignments (function_id);
CREATE INDEX IF NOT EXISTS idx_cook_assign_cook ON public.cook_assignments (cook_id);
CREATE INDEX IF NOT EXISTS idx_cook_assign_item ON public.cook_assignments (menu_item_id);
CREATE INDEX IF NOT EXISTS idx_grocery_tenant ON public.grocery_orders (tenant_id);
CREATE INDEX IF NOT EXISTS idx_grocery_fn ON public.grocery_orders (function_id);
CREATE INDEX IF NOT EXISTS idx_staff_bookings_tenant ON public.staff_bookings (tenant_id);
CREATE INDEX IF NOT EXISTS idx_staff_bookings_fn ON public.staff_bookings (function_id);
CREATE INDEX IF NOT EXISTS idx_utensil_mov_tenant ON public.utensil_movements (tenant_id);
CREATE INDEX IF NOT EXISTS idx_utensil_mov_fn ON public.utensil_movements (function_id);
CREATE INDEX IF NOT EXISTS idx_utensil_mov_utensil ON public.utensil_movements (utensil_id);
CREATE INDEX IF NOT EXISTS idx_event_services_tenant ON public.event_services (tenant_id);
CREATE INDEX IF NOT EXISTS idx_event_services_event ON public.event_services (event_id);
CREATE INDEX IF NOT EXISTS idx_event_services_fn ON public.event_services (function_id);
CREATE INDEX IF NOT EXISTS idx_event_todos_tenant ON public.event_todos (tenant_id);
CREATE INDEX IF NOT EXISTS idx_event_todos_event ON public.event_todos (event_id);
CREATE INDEX IF NOT EXISTS idx_cost_overheads_tenant ON public.cost_overheads (tenant_id);
CREATE INDEX IF NOT EXISTS idx_bills_tenant ON public.bills (tenant_id);
CREATE INDEX IF NOT EXISTS idx_bills_event ON public.bills (event_id);
CREATE INDEX IF NOT EXISTS idx_bills_fn ON public.bills (function_id);
CREATE INDEX IF NOT EXISTS idx_ledger_tenant_date ON public.ledger_entries (tenant_id, entry_date DESC);
CREATE INDEX IF NOT EXISTS idx_ledger_event ON public.ledger_entries (event_id);
CREATE INDEX IF NOT EXISTS idx_ledger_fn ON public.ledger_entries (function_id);
CREATE INDEX IF NOT EXISTS idx_ledger_bill ON public.ledger_entries (bill_id);
CREATE INDEX IF NOT EXISTS idx_ledger_rev ON public.ledger_entries (reverses_entry_id);
CREATE INDEX IF NOT EXISTS idx_ledger_created_by ON public.ledger_entries (created_by);
CREATE INDEX IF NOT EXISTS idx_period_locks_by ON public.period_locks (locked_by);

-- Append-only ledger enforcement (PRD S28 & S46)
CREATE OR REPLACE FUNCTION public.prevent_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'Ledger entries are append-only; use a reversal entry instead of editing or deleting.';
END;
$$;

CREATE OR REPLACE TRIGGER trg_ledger_immutable
  BEFORE UPDATE OR DELETE ON public.ledger_entries
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_ledger_mutation();

-- RLS Enabled with single clear policies per role
ALTER TABLE public.cooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cook_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grocery_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.utensils_master ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.utensil_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_todos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cost_overheads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.period_locks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cooks_tenant" ON public.cooks FOR ALL TO authenticated USING (tenant_id = public.current_tenant_id());
CREATE POLICY "cook_assignments_tenant" ON public.cook_assignments FOR ALL TO authenticated USING (tenant_id = public.current_tenant_id());
CREATE POLICY "store_items_tenant" ON public.store_items FOR ALL TO authenticated USING (tenant_id = public.current_tenant_id());
CREATE POLICY "grocery_orders_tenant" ON public.grocery_orders FOR ALL TO authenticated USING (tenant_id = public.current_tenant_id());
CREATE POLICY "staff_bookings_tenant" ON public.staff_bookings FOR ALL TO authenticated USING (tenant_id = public.current_tenant_id());
CREATE POLICY "utensils_master_tenant" ON public.utensils_master FOR ALL TO authenticated USING (tenant_id = public.current_tenant_id());
CREATE POLICY "utensil_movements_tenant" ON public.utensil_movements FOR ALL TO authenticated USING (tenant_id = public.current_tenant_id());
CREATE POLICY "event_services_tenant" ON public.event_services FOR ALL TO authenticated USING (tenant_id = public.current_tenant_id());
CREATE POLICY "event_todos_tenant" ON public.event_todos FOR ALL TO authenticated USING (tenant_id = public.current_tenant_id());
CREATE POLICY "cost_overheads_owner_accounts" ON public.cost_overheads FOR ALL TO authenticated USING (tenant_id = public.current_tenant_id() AND public.current_staff_role() IN ('owner', 'accounts'));
CREATE POLICY "bills_owner_accounts" ON public.bills FOR ALL TO authenticated USING (tenant_id = public.current_tenant_id() AND public.current_staff_role() IN ('owner', 'accounts'));
CREATE POLICY "ledger_owner_accounts" ON public.ledger_entries FOR ALL TO authenticated USING (tenant_id = public.current_tenant_id() AND public.current_staff_role() IN ('owner', 'accounts'));
CREATE POLICY "period_locks_owner_accounts" ON public.period_locks FOR ALL TO authenticated USING (tenant_id = public.current_tenant_id() AND public.current_staff_role() IN ('owner', 'accounts'));

