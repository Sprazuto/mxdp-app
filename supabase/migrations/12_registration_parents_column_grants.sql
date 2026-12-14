-- Migration: 12_registration_parents_column_grants.sql
-- Description: Narrow the SELECT grant on registration_parents to the
--   columns the parent portal actually reads
--
-- Migration 07 granted a TABLE-WIDE SELECT on public.registration_parents to
-- authenticated so the /dasbor portal can resolve the caller's link rows.
-- That grant also covers linked_by — the audit column recording which admin
-- account created the link — and linked_at, neither of which the portal
-- reads. This migration replaces the table-wide grant with a column-level
-- grant on exactly the two columns the portal references as `authenticated`
-- (src/lib/parent/data.ts):
--   - registration_id  — the SELECT list of listLinkedRegistrationIds
--   - parent_user_id   — its WHERE filter; Postgres column privileges apply
--     to qual columns too, not only the select list
-- linked_by stays service-role only: a signed-in parent can no longer read
-- which admin account created their link, and PostgREST rejects the column
-- with a permission error before RLS is even consulted.
--
-- The RLS policy "Parents read own registration links" is intentionally
-- untouched — policy expressions are evaluated as the table owner, so RLS
-- does not depend on the caller's column grants. Row scoping is unchanged;
-- only the readable column set narrows.
--
-- Idempotent: REVOKE/GRANT are repeatable; re-running is a no-op.
--
-- NOT YET APPLIED — apply remotely via Supabase Management API
--   POST /v1/projects/<ref>/database/query
-- (same method as migrations 03-11 — do not `supabase link`).

REVOKE SELECT ON public.registration_parents FROM authenticated;
GRANT SELECT (registration_id, parent_user_id)
    ON public.registration_parents TO authenticated;

-- ---------------------------------------------------------------------------
-- Rollback (manual — restores the exact post-07 grant posture):
--
--   REVOKE SELECT (registration_id, parent_user_id)
--       ON public.registration_parents FROM authenticated;
--   GRANT SELECT ON public.registration_parents TO authenticated;
--
-- Note this rollback re-exposes linked_by/linked_at to authenticated; prefer
-- fixing forward over rolling back.
-- ---------------------------------------------------------------------------
