-- Migration: 08_attendance.sql
-- Description: Minimal attendance logging for linked children
--   (admin writes via the service role; parents read their own linked rows)
--
-- Adds public.attendance_entries — one row per registration per calendar
-- date per session. Rows are written exclusively by the service role (the
-- admin "Kehadiran" panel on a registration's detail page); no
-- INSERT/UPDATE/DELETE grant or policy exists for anon/authenticated, so a
-- parent can never record, edit or delete attendance. The public PPDB form
-- never writes here either.
--
-- Row-level access for parents:
--   - SELECT limited to attendance rows whose registration_id is linked to
--     the caller via public.registration_parents (migration 07), narrowed
--     to the column set /dasbor renders. The audit columns (recorded_by,
--     updated_by, created_at, updated_at) and the entry internals stay
--     service-role only — parents never see which admin account wrote a row.
--   - `notes` IS inside the parent grant deliberately: it is the
--     parent-facing remark for that day (e.g. reason an izin was granted).
--     Internal-only comments do not belong in this column.
--
-- Enum semantics reuse the codebase's existing style — uppercase TEXT +
-- CHECK constraint, matching registrations.status and registrations.gender:
--   session: 'PAGI' (morning session) / 'SIANG' (afternoon session).
--     Widening later = replace the CHECK, no column migration needed.
--   status:  'HADIR' present / 'SAKIT' sick / 'IZIN' excused / 'ALPA'
--     unexcused — the standard Indonesian attendance codes.
--
-- Idempotent: IF NOT EXISTS / DROP POLICY IF EXISTS and repeatable
-- GRANT/REVOKE; re-running is a no-op.
--
-- NOT YET APPLIED — apply remotely via Supabase Management API
--   POST /v1/projects/<ref>/database/query
-- (same method as migrations 03-07 — do not `supabase link`).

CREATE TABLE IF NOT EXISTS public.attendance_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    registration_id UUID NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
    attendance_date DATE NOT NULL,
    session TEXT NOT NULL CHECK (session IN ('PAGI', 'SIANG')),
    status TEXT NOT NULL CHECK (status IN ('HADIR', 'SAKIT', 'IZIN', 'ALPA')),
    notes TEXT CHECK (notes IS NULL OR char_length(notes) <= 1000),
    -- Audit trail: who recorded the entry and who last edited it. NULL when
    -- the acting admin user is later deleted.
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    recorded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    UNIQUE (registration_id, attendance_date, session)
);

CREATE INDEX IF NOT EXISTS idx_attendance_entries_registration
    ON public.attendance_entries (registration_id, attendance_date DESC);

ALTER TABLE public.attendance_entries ENABLE ROW LEVEL SECURITY;

-- Parents read only attendance for registrations linked to their account.
-- The EXISTS subquery resolves the caller's links under the migration-07
-- "Parents read own registration links" policy on registration_parents —
-- same pattern as the registrations SELECT policy.
DROP POLICY IF EXISTS "Linked parents read own attendance" ON public.attendance_entries;
CREATE POLICY "Linked parents read own attendance"
    ON public.attendance_entries
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.registration_parents rp
            WHERE rp.registration_id = attendance_entries.registration_id
              AND rp.parent_user_id = auth.uid()
        )
    );

-- No write path for public roles: recording is admin-controlled via the
-- service role, which bypasses RLS and needs no policy.
REVOKE ALL ON public.attendance_entries FROM anon;
REVOKE ALL ON public.attendance_entries FROM authenticated;
GRANT SELECT (id, registration_id, attendance_date, session, status, notes)
    ON public.attendance_entries TO authenticated;

-- ---------------------------------------------------------------------------
-- Rollback (manual — restores the EXACT pre-08 state, which is "the table
-- never existed"; nothing else was touched):
--
--   DROP POLICY IF EXISTS "Linked parents read own attendance" ON public.attendance_entries;
--   DROP TABLE IF EXISTS public.attendance_entries;
--
--   - registrations / registration_parents / inquiries grants and policies
--     are untouched by this migration and must not be touched in rollback.
--   - If the live project accumulated grant drift beyond the documented
--     baseline, snapshot first:
--       SELECT grantee, privilege_type, table_name
--         FROM information_schema.role_table_grants
--        WHERE table_schema='public' AND table_name='attendance_entries';
--       SELECT grantee, privilege_type, column_name
--         FROM information_schema.column_privileges
--        WHERE table_schema='public' AND table_name='attendance_entries';
-- ---------------------------------------------------------------------------
