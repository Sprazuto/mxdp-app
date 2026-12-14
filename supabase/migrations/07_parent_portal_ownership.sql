-- Migration: 07_parent_portal_ownership.sql
-- Description: Explicit parent-account ownership of registrations
--   (parent portal /dasbor — admin-controlled linking only)
--
-- Adds public.registration_parents, the ONLY source of truth for which
-- auth.users may read which registrations. Rows are written exclusively by
-- the service role (the admin "Tautkan akun orang tua" action on a
-- registration's detail page); no INSERT/UPDATE/DELETE grant or policy
-- exists for anon/authenticated, so a parent can never claim a registration
-- — not by matching email, phone or registration_number. The public PPDB
-- form never writes here either: signing up for the portal and owning a
-- registration are deliberately separate, admin-verified steps.
--
-- Row-level access for parents:
--   - registration_parents: SELECT limited to the caller's own link rows
--     (this is also what lets the registrations policy's EXISTS subquery
--     resolve the caller's links under RLS).
--   - registrations: SELECT via EXISTS on the caller's links, narrowed to
--     the column set /dasbor renders — parent PII columns (parent_name,
--     parent_phone, parent_email, notes, child_dob, gender) stay service-
--     role only.
--
-- Grant re-scope (inherited from migration 02, tightened here):
--   - UPDATE revoked from authenticated outright. Migration 04 removed the
--     UPDATE policies so the privilege was already dead; this removes the
--     grant too.
--   - Table-wide SELECT replaced by a column-level SELECT grant on the
--     dashboard columns only.
--
-- Idempotent: IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS and
-- repeatable GRANT/REVOKE; re-running is a no-op.
--
-- NOT YET APPLIED — apply remotely via Supabase Management API
--   POST /v1/projects/<ref>/database/query
-- (same method as migrations 03-06 — do not `supabase link`).

CREATE TABLE IF NOT EXISTS public.registration_parents (
    registration_id UUID NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
    parent_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    linked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Audit trail: which admin account created the link. NULL when the
    -- linking admin user is later deleted.
    linked_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    PRIMARY KEY (registration_id, parent_user_id)
);

CREATE INDEX IF NOT EXISTS idx_registration_parents_user
    ON public.registration_parents (parent_user_id);
CREATE INDEX IF NOT EXISTS idx_registration_parents_registration
    ON public.registration_parents (registration_id);

ALTER TABLE public.registration_parents ENABLE ROW LEVEL SECURITY;

-- Parents read only their own link rows.
DROP POLICY IF EXISTS "Parents read own registration links" ON public.registration_parents;
CREATE POLICY "Parents read own registration links"
    ON public.registration_parents
    FOR SELECT
    TO authenticated
    USING (parent_user_id = auth.uid());

-- No write path for public roles: linking is admin-controlled via the
-- service role, which bypasses RLS and needs no policy.
REVOKE ALL ON public.registration_parents FROM anon;
REVOKE ALL ON public.registration_parents FROM authenticated;
GRANT SELECT ON public.registration_parents TO authenticated;

-- Registrations: drop the dead broad privileges granted in migration 02 and
-- replace them with a column-narrowed grant scoped by the link policy.
REVOKE UPDATE ON public.registrations FROM authenticated;
REVOKE SELECT ON public.registrations FROM authenticated;
GRANT SELECT (id, created_at, registration_number, child_full_name,
              child_nickname, program_applied, status)
    ON public.registrations TO authenticated;

DROP POLICY IF EXISTS "Linked parents read own registrations" ON public.registrations;
CREATE POLICY "Linked parents read own registrations"
    ON public.registrations
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.registration_parents rp
            WHERE rp.registration_id = registrations.id
              AND rp.parent_user_id = auth.uid()
        )
    );

-- ---------------------------------------------------------------------------
-- Rollback (manual — restores the EXACT pre-07 grant posture, nothing more):
--
--   DROP POLICY IF EXISTS "Linked parents read own registrations" ON public.registrations;
--   DROP POLICY IF EXISTS "Parents read own registration links" ON public.registration_parents;
--   REVOKE SELECT (id, created_at, registration_number, child_full_name,
--                  child_nickname, program_applied, status)
--       ON public.registrations FROM authenticated;
--   DROP TABLE IF EXISTS public.registration_parents;
--   GRANT SELECT, UPDATE ON public.registrations TO authenticated;
--
-- Why this is the exact pre-state and not a blind privilege restore:
--   - Migration 02 granted SELECT, UPDATE on registrations to authenticated;
--     migration 04 dropped the policies but left those grants in place
--     (inert — a grant without a matching policy yields zero rows). This
--     migration only narrowed those grants; the rollback puts them back.
--   - It deliberately does NOT recreate the 02-era SELECT/UPDATE policies —
--     re-adding those would expose every applicant row to any signed-in
--     user and is NOT part of the pre-07 state.
--   - anon privileges (INSERT on registrations/inquiries) were never
--     touched here and must not be touched in rollback either.
--   - If the live project accumulated grant drift beyond the documented
--     baseline, snapshot first:
--       SELECT grantee, privilege_type, table_name
--         FROM information_schema.role_table_grants
--        WHERE table_schema='public' AND table_name IN
--              ('registrations','registration_parents');
--       SELECT grantee, privilege_type, column_name
--         FROM information_schema.column_privileges
--        WHERE table_schema='public' AND table_name='registrations';
-- ---------------------------------------------------------------------------
