-- Migration: 04_applicant_rls_lockdown.sql
-- Description: Restrict applicant PII (inquiries, registrations) to
-- service_role-only SELECT/UPDATE while keeping public form INSERT open.
--
-- Applied remotely via Supabase Management API
--   POST /v1/projects/xfuhblvopseswfownnmf/database/query
-- on 2026-12-13 (direct Postgres unreachable from the working machine;
-- Management API used the supabase CLI's own authenticated session).
--
-- Rationale: the policies dropped below allowed ANY authenticated session to
-- read and update all applicant rows. service_role has BYPASSRLS, so the API
-- routes' service key retains full read/update access with no policies at
-- all; anon/authenticated lose all non-INSERT row access under RLS.
-- auth.users currently holds 0 rows and disable_signup=true, so no live
-- account depends on the removed policies.
--
-- Companion Auth config change applied via Management API at the same time
-- (Auth settings are not expressible in SQL; recorded here for audit):
--   PATCH /v1/projects/xfuhblvopseswfownnmf/config/auth
--     site_url:       "https://mxdp.vercel.app"
--     uri_allow_list: "https://mxdp.vercel.app,https://mxdp.vercel.app/**,
--                      http://localhost:3000,http://localhost:3000/**"
--     disable_signup: true  (already true; asserted, unchanged)
--   Full pre-change config (rollback source):
--   .worker-backups/pre-rls-auth-20261213/auth-config-before.json

-- Re-assert RLS (already enabled on both tables).
ALTER TABLE public.inquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registrations ENABLE ROW LEVEL SECURITY;

-- Remove the broad "any authenticated user reads/updates everything" policies.
DROP POLICY IF EXISTS "Allow authenticated select on inquiries" ON public.inquiries;
DROP POLICY IF EXISTS "Allow authenticated update on inquiries" ON public.inquiries;
DROP POLICY IF EXISTS "Allow authenticated select on registrations" ON public.registrations;
DROP POLICY IF EXISTS "Allow authenticated update on registrations" ON public.registrations;

-- Public form INSERT stays open. Policy now lists authenticated explicitly:
-- in this project `authenticated` is NOT a member of `anon`, so an anon-only
-- policy would not cover signed-in sessions submitting the same public form.
DROP POLICY IF EXISTS "Allow public insert on inquiries" ON public.inquiries;
CREATE POLICY "Allow public insert on inquiries"
    ON public.inquiries
    FOR INSERT
    TO anon, authenticated
    WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public insert on registrations" ON public.registrations;
CREATE POLICY "Allow public insert on registrations"
    ON public.registrations
    FOR INSERT
    TO anon, authenticated
    WITH CHECK (true);

-- rate_limit_buckets / check_rate_limit deliberately untouched (no policies
-- on the table by design; EXECUTE already restricted to service_role).

-- ---------------------------------------------------------------------------
-- Rollback (manual — restores the pre-2026-12-13 posture):
--
--   DROP POLICY IF EXISTS "Allow public insert on inquiries" ON public.inquiries;
--   CREATE POLICY "Allow public insert on inquiries"
--       ON public.inquiries FOR INSERT TO anon WITH CHECK (true);
--   DROP POLICY IF EXISTS "Allow public insert on registrations" ON public.registrations;
--   CREATE POLICY "Allow public insert on registrations"
--       ON public.registrations FOR INSERT TO anon WITH CHECK (true);
--   CREATE POLICY "Allow authenticated select on inquiries"
--       ON public.inquiries FOR SELECT TO authenticated USING (true);
--   CREATE POLICY "Allow authenticated update on inquiries"
--       ON public.inquiries FOR UPDATE TO authenticated USING (true);
--   CREATE POLICY "Allow authenticated select on registrations"
--       ON public.registrations FOR SELECT TO authenticated USING (true);
--   CREATE POLICY "Allow authenticated update on registrations"
--       ON public.registrations FOR UPDATE TO authenticated USING (true);
--
--   Auth config rollback: PATCH /v1/projects/xfuhblvopseswfownnmf/config/auth
--   with .worker-backups/pre-rls-auth-20261213/auth-config-before.json
--   (site_url "https://mxdp-app-sprazutos-projects.vercel.app/" and the old
--   uri_allow_list including the mxdp-*-app-sprazutos-projects wildcard).
-- ---------------------------------------------------------------------------
