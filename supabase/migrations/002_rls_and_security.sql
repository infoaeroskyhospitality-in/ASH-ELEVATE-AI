-- Row-Level Security (RLS) & Immutability Triggers for Catering Desk
-- Enforces PRD S8, S9 (Multi-Tenant Isolation), S10 (RBAC), S37/S47 (Immutable Audit Log)

-- Helper functions reading JWT claims when Supabase Auth is used directly
CREATE OR REPLACE FUNCTION public.current_tenant_id()
RETURNS UUID
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT COALESCE(
    NULLIF(current_setting('request.jwt.claims', true)::jsonb ->> 'tenant_id', '')::uuid,
    (SELECT tenant_id FROM public.staff_users WHERE auth_user_id = auth.uid() LIMIT 1)
  );
$$;

CREATE OR REPLACE FUNCTION public.current_staff_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT COALESCE(
    NULLIF(current_setting('request.jwt.claims', true)::jsonb ->> 'staff_role', ''),
    (SELECT role FROM public.staff_users WHERE auth_user_id = auth.uid() LIMIT 1)
  );
$$;

-- Enable RLS on every tenant-scoped table
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_functions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dishes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dish_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.function_menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approval_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Tenant isolation policies
CREATE POLICY "tenant_read_own" ON public.tenants
  FOR SELECT USING (id = public.current_tenant_id());

CREATE POLICY "tenant_owner_update" ON public.tenants
  FOR UPDATE USING (id = public.current_tenant_id() AND public.current_staff_role() = 'owner');

CREATE POLICY "staff_tenant_isolation" ON public.staff_users
  FOR SELECT USING (tenant_id = public.current_tenant_id());

CREATE POLICY "staff_owner_manage" ON public.staff_users
  FOR ALL USING (tenant_id = public.current_tenant_id() AND public.current_staff_role() = 'owner');

CREATE POLICY "sessions_tenant_isolation" ON public.staff_sessions
  FOR ALL USING (tenant_id = public.current_tenant_id());

CREATE POLICY "customers_restricted_read" ON public.customers
  FOR SELECT USING (
    tenant_id = public.current_tenant_id()
    AND public.current_staff_role() IN ('owner', 'manager', 'accounts')
  );

CREATE POLICY "customers_owner_manager_write" ON public.customers
  FOR ALL USING (
    tenant_id = public.current_tenant_id()
    AND public.current_staff_role() IN ('owner', 'manager')
  );

CREATE POLICY "events_tenant_read" ON public.events
  FOR SELECT USING (tenant_id = public.current_tenant_id());

CREATE POLICY "events_owner_manager_write" ON public.events
  FOR ALL USING (
    tenant_id = public.current_tenant_id()
    AND public.current_staff_role() IN ('owner', 'manager')
  );

CREATE POLICY "functions_tenant_read" ON public.event_functions
  FOR SELECT USING (tenant_id = public.current_tenant_id());

CREATE POLICY "functions_owner_manager_write" ON public.event_functions
  FOR ALL USING (
    tenant_id = public.current_tenant_id()
    AND public.current_staff_role() IN ('owner', 'manager')
  );

CREATE POLICY "dishes_read_global_or_tenant" ON public.dishes
  FOR SELECT USING (tenant_id IS NULL OR tenant_id = public.current_tenant_id());

CREATE POLICY "dishes_edit_roles" ON public.dishes
  FOR ALL USING (
    tenant_id = public.current_tenant_id()
    AND public.current_staff_role() IN ('owner', 'manager', 'kitchen')
  );

CREATE POLICY "aliases_tenant_isolation" ON public.dish_aliases
  FOR ALL USING (tenant_id = public.current_tenant_id());

CREATE POLICY "packages_tenant_read" ON public.packages
  FOR SELECT USING (tenant_id = public.current_tenant_id());

CREATE POLICY "packages_owner_manager_write" ON public.packages
  FOR ALL USING (
    tenant_id = public.current_tenant_id()
    AND public.current_staff_role() IN ('owner', 'manager')
  );

CREATE POLICY "menu_items_tenant_read" ON public.function_menu_items
  FOR SELECT USING (tenant_id = public.current_tenant_id());

CREATE POLICY "menu_items_owner_manager_write" ON public.function_menu_items
  FOR ALL USING (
    tenant_id = public.current_tenant_id()
    AND public.current_staff_role() IN ('owner', 'manager')
  );

CREATE POLICY "approval_links_owner_manager" ON public.approval_links
  FOR ALL USING (
    tenant_id = public.current_tenant_id()
    AND public.current_staff_role() IN ('owner', 'manager')
  );

CREATE POLICY "customer_approvals_owner_manager" ON public.customer_approvals
  FOR ALL USING (
    tenant_id = public.current_tenant_id()
    AND public.current_staff_role() IN ('owner', 'manager')
  );

CREATE POLICY "event_files_tenant_read" ON public.event_files
  FOR SELECT USING (tenant_id = public.current_tenant_id());

CREATE POLICY "event_files_owner_manager_write" ON public.event_files
  FOR ALL USING (
    tenant_id = public.current_tenant_id()
    AND public.current_staff_role() IN ('owner', 'manager')
  );

-- Audit Logs: Insert + Select only (immutable per S37 & S47)
CREATE POLICY "audit_logs_read_owner_accounts" ON public.audit_logs
  FOR SELECT USING (
    tenant_id = public.current_tenant_id()
    AND public.current_staff_role() IN ('owner', 'accounts')
  );

CREATE POLICY "audit_logs_insert_any_tenant" ON public.audit_logs
  FOR INSERT WITH CHECK (tenant_id = public.current_tenant_id());

CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'Audit log entries are immutable and cannot be modified or deleted.';
END;
$$;

CREATE OR REPLACE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_audit_log_mutation();

-- Private Storage Bucket for Event Files (S24: No public URLs)
INSERT INTO storage.buckets (id, name, public)
VALUES ('event-files', 'event-files', false)
ON CONFLICT (id) DO NOTHING;

