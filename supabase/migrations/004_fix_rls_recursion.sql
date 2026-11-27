-- Fix RLS infinite recursion on staff_users by delegating lookup to a private-schema SECURITY DEFINER helper
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.staff_context()
RETURNS TABLE(tenant_id UUID, role TEXT)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;
  RETURN QUERY
    SELECT s.tenant_id, s.role
    FROM public.staff_users s
    WHERE s.auth_user_id = auth.uid()
    LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION private.staff_context() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.staff_context() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.current_tenant_id()
RETURNS UUID
LANGUAGE sql
STABLE
SET search_path = public, private
AS $$
  SELECT COALESCE(
    NULLIF(current_setting('request.jwt.claims', true)::jsonb ->> 'tenant_id', '')::uuid,
    (SELECT sc.tenant_id FROM private.staff_context() sc LIMIT 1)
  );
$$;

CREATE OR REPLACE FUNCTION public.current_staff_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SET search_path = public, private
AS $$
  SELECT COALESCE(
    NULLIF(current_setting('request.jwt.claims', true)::jsonb ->> 'staff_role', ''),
    (SELECT sc.role FROM private.staff_context() sc LIMIT 1)
  );
$$;

