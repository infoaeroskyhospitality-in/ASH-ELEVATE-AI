-- Covering indexes for all foreign keys (Supabase Performance Advisor 0001)
CREATE INDEX IF NOT EXISTS idx_approval_links_tenant ON public.approval_links (tenant_id);
CREATE INDEX IF NOT EXISTS idx_approval_links_function ON public.approval_links (function_id);
CREATE INDEX IF NOT EXISTS idx_approval_links_created_by ON public.approval_links (created_by);

CREATE INDEX IF NOT EXISTS idx_customer_approvals_tenant ON public.customer_approvals (tenant_id);
CREATE INDEX IF NOT EXISTS idx_customer_approvals_link ON public.customer_approvals (approval_link_id);
CREATE INDEX IF NOT EXISTS idx_customer_approvals_function ON public.customer_approvals (function_id);
CREATE INDEX IF NOT EXISTS idx_customer_approvals_reviewed_by ON public.customer_approvals (reviewed_by);

CREATE INDEX IF NOT EXISTS idx_customers_tenant ON public.customers (tenant_id);
CREATE INDEX IF NOT EXISTS idx_dish_aliases_dish ON public.dish_aliases (dish_id);
CREATE INDEX IF NOT EXISTS idx_dishes_tenant ON public.dishes (tenant_id);

CREATE INDEX IF NOT EXISTS idx_event_files_tenant ON public.event_files (tenant_id);
CREATE INDEX IF NOT EXISTS idx_event_files_event ON public.event_files (event_id);
CREATE INDEX IF NOT EXISTS idx_event_files_function ON public.event_files (function_id);
CREATE INDEX IF NOT EXISTS idx_event_files_uploaded_by ON public.event_files (uploaded_by);

CREATE INDEX IF NOT EXISTS idx_event_functions_event ON public.event_functions (event_id);
CREATE INDEX IF NOT EXISTS idx_events_customer ON public.events (customer_id);
CREATE INDEX IF NOT EXISTS idx_events_manager ON public.events (manager_id);

CREATE INDEX IF NOT EXISTS idx_function_menu_items_function ON public.function_menu_items (function_id);
CREATE INDEX IF NOT EXISTS idx_function_menu_items_dish ON public.function_menu_items (dish_id);

CREATE INDEX IF NOT EXISTS idx_packages_tenant ON public.packages (tenant_id);
CREATE INDEX IF NOT EXISTS idx_staff_sessions_tenant ON public.staff_sessions (tenant_id);
CREATE INDEX IF NOT EXISTS idx_staff_sessions_user ON public.staff_sessions (user_id);

