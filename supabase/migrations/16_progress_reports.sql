-- Migration: 16_progress_reports.sql
-- Description: Per-period student progress reports (laporan perkembangan)
--   authored by the wali kelas/guru through /staf, read-only for school
--   leaders, and visible to parents in /dasbor once published.
--
-- Adds public.progress_reports — one row per (registration, period):
--   - registration_id  — the student the report describes (CASCADE with the
--                        registration; a report without its student is
--                        meaningless).
--   - rombel_id        — the rombel the report was written under, snapshotted
--                        at write time (SET NULL on rombel delete so history
--                        survives a class being dissolved). This is the
--                        column the guru RLS scope reads, so an old report
--                        stays with the class that produced it even when the
--                        student later moves rombel.
--   - staff_id         — the authoring teacher (public.staff row, NOT the
--                        auth uid); SET NULL on staff delete, like
--                        created_by on other tables — the report stays
--                        readable for parents/leaders after a teacher leaves.
--   - period           — free label ('Semester Ganjil 2025/2026'), unique per
--                        student so the same period cannot be duplicated.
--   - aspects          — JSONB object keyed by the fixed PAUD aspect set
--                        (MOTORIK, BAHASA, SOSIAL, KOGNITIF, AGAMA_MORAL),
--                        each value a 1..2000-char narrative. A CHECK
--                        constraint rejects unknown keys/non-string values.
--   - notes            — general teacher note (catatan), optional.
--   - status           — 'DRAFT' | 'PUBLISHED'; parents only ever see
--                        PUBLISHED rows, mirroring activity_posts (migr. 10).
--   - published_at     — stamped by the app when publishing; kept after an
--                        unpublish as an audit trail.
--   - seed_tag         — internal cleanup marker, never granted to
--                        authenticated (same convention as migrations
--                        09/13).
--
-- Row-level access (authenticated role):
--   - Leaders (ADMIN, KEPALA_SEKOLAH): SELECT everything — the school head
--     reads all reports; she still has no write path (she observes).
--   - GURU: SELECT/INSERT/UPDATE/DELETE, but only for rows inside her
--     assigned rombel(s) (rombel_teachers, same scoping idiom as migration
--     13). staff_id is forced to her own staff row on write so authorship
--     cannot be forged, and a WITH CHECK requires registration_id to be a
--     student actually placed in the report's rombel — she cannot attach a
--     report to another class's child by quoting her own rombel_id. DELETE
--     is draft-only: retracting a published report goes through an unpublish
--     (status back to DRAFT), keeping an audit trail instead of erasing
--     something parents may already have read. Update grants exclude
--     registration_id/rombel_id/staff_id, so a report can never be retargeted
--     after creation.
--   - Parents: SELECT only where status='PUBLISHED' AND the report's
--     registration is linked to their auth user via registration_parents
--     (migration 07) — the exact pattern activity_posts uses in migration
--     10. Drafts and other children are invisible; no parent write path.
--   - anon: no grant at all — the table does not exist for the public role.
--
-- Idempotent: IF NOT EXISTS / DROP POLICY IF EXISTS / repeatable
-- GRANT/REVOKE; re-running is a no-op.
--
-- Prerequisites: migrations 07 (registration_parents) and 13 (staff,
-- rombel, rombel_teachers, current_staff_id/current_staff_role) applied.
-- NOT YET APPLIED — apply remotely via Supabase Management API
--   POST /v1/projects/<ref>/database/query
-- (same method as migrations 03-13 — do not `supabase link`).

-- ===========================================================================
-- 1. Table
-- ===========================================================================

-- Fixed PAUD aspect set for progress_reports.aspects — a CHECK constraint
-- cannot host a subquery, so the shape test lives in an IMMUTABLE predicate
-- (pure function of its input; EXECUTE stays internal-facing like the
-- migration-13 staff helpers).
CREATE OR REPLACE FUNCTION public.progress_report_aspects_valid(a jsonb)
RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT jsonb_typeof(a) = 'object'
       AND NOT EXISTS (
           SELECT 1 FROM jsonb_each(a) AS e(key, value)
           WHERE e.key NOT IN ('MOTORIK', 'BAHASA', 'SOSIAL', 'KOGNITIF', 'AGAMA_MORAL')
              OR jsonb_typeof(e.value) <> 'string'
              OR char_length(e.value #>> '{}') NOT BETWEEN 1 AND 2000
       )
$$;

REVOKE ALL ON FUNCTION public.progress_report_aspects_valid(jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.progress_report_aspects_valid(jsonb) TO authenticated;

CREATE TABLE IF NOT EXISTS public.progress_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    registration_id UUID NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
    rombel_id UUID REFERENCES public.rombel(id) ON DELETE SET NULL,
    staff_id UUID REFERENCES public.staff(id) ON DELETE SET NULL,
    period TEXT NOT NULL CHECK (char_length(period) BETWEEN 1 AND 60),
    aspects JSONB NOT NULL DEFAULT '{}'::jsonb,
    notes TEXT CHECK (notes IS NULL OR char_length(notes) <= 2000),
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED')),
    published_at TIMESTAMPTZ,
    seed_tag TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (registration_id, period),
    CHECK (public.progress_report_aspects_valid(aspects))
);

CREATE INDEX IF NOT EXISTS idx_progress_reports_registration
    ON public.progress_reports (registration_id);
CREATE INDEX IF NOT EXISTS idx_progress_reports_rombel
    ON public.progress_reports (rombel_id) WHERE rombel_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_progress_reports_status
    ON public.progress_reports (status, published_at DESC);

ALTER TABLE public.progress_reports ENABLE ROW LEVEL SECURITY;

-- ===========================================================================
-- 2. Staff read — leaders see everything; a guru sees her rombels' reports
--    (and always rows she authored, so history stays reachable if a student
--    moves class after the report was written).
-- ===========================================================================

DROP POLICY IF EXISTS "Staff read scoped progress reports" ON public.progress_reports;
CREATE POLICY "Staff read scoped progress reports"
    ON public.progress_reports
    FOR SELECT
    TO authenticated
    USING (
        public.current_staff_role() IN ('ADMIN', 'KEPALA_SEKOLAH')
        OR (
            public.current_staff_role() = 'GURU'
            AND (
                staff_id = public.current_staff_id()
                OR rombel_id IN (
                    SELECT rt.rombel_id FROM public.rombel_teachers rt
                    WHERE rt.staff_id = public.current_staff_id()
                )
            )
        )
    );

-- ===========================================================================
-- 3. Parent read — published reports for the caller's own linked children
--    only (registration_parents, migration 07). Drafts never resolve.
-- ===========================================================================

DROP POLICY IF EXISTS "Parents read published reports for linked children" ON public.progress_reports;
CREATE POLICY "Parents read published reports for linked children"
    ON public.progress_reports
    FOR SELECT
    TO authenticated
    USING (
        status = 'PUBLISHED'
        AND EXISTS (
            SELECT 1 FROM public.registration_parents rp
            WHERE rp.registration_id = progress_reports.registration_id
              AND rp.parent_user_id = auth.uid()
        )
    );

-- ===========================================================================
-- 4. Guru write — create/update/delete inside her assigned rombels only.
--    staff_id is forced to her own staff row; the EXISTS clause pins the
--    report to a student who is actually in the report's rombel. DELETE is
--    restricted to DRAFT rows — a published report is retracted by
--    unpublishing, not erased.
-- ===========================================================================

DROP POLICY IF EXISTS "Guru create reports for own rombel" ON public.progress_reports;
CREATE POLICY "Guru create reports for own rombel"
    ON public.progress_reports
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.current_staff_role() = 'GURU'
        AND staff_id = public.current_staff_id()
        AND rombel_id IN (
            SELECT rt.rombel_id FROM public.rombel_teachers rt
            WHERE rt.staff_id = public.current_staff_id()
        )
        AND EXISTS (
            SELECT 1 FROM public.registrations r
            WHERE r.id = registration_id
              AND r.rombel_id = progress_reports.rombel_id
        )
    );

DROP POLICY IF EXISTS "Guru update own-rombel reports" ON public.progress_reports;
CREATE POLICY "Guru update own-rombel reports"
    ON public.progress_reports
    FOR UPDATE
    TO authenticated
    USING (
        public.current_staff_role() = 'GURU'
        AND (
            staff_id = public.current_staff_id()
            OR rombel_id IN (
                SELECT rt.rombel_id FROM public.rombel_teachers rt
                WHERE rt.staff_id = public.current_staff_id()
            )
        )
    )
    WITH CHECK (
        public.current_staff_role() = 'GURU'
        AND staff_id = public.current_staff_id()
        AND rombel_id IN (
            SELECT rt.rombel_id FROM public.rombel_teachers rt
            WHERE rt.staff_id = public.current_staff_id()
        )
        AND EXISTS (
            SELECT 1 FROM public.registrations r
            WHERE r.id = registration_id
              AND r.rombel_id = progress_reports.rombel_id
        )
    );

DROP POLICY IF EXISTS "Guru delete draft reports in own rombel" ON public.progress_reports;
CREATE POLICY "Guru delete draft reports in own rombel"
    ON public.progress_reports
    FOR DELETE
    TO authenticated
    USING (
        status = 'DRAFT'
        AND public.current_staff_role() = 'GURU'
        AND (
            staff_id = public.current_staff_id()
            OR rombel_id IN (
                SELECT rt.rombel_id FROM public.rombel_teachers rt
                WHERE rt.staff_id = public.current_staff_id()
            )
        )
    );

-- ===========================================================================
-- 5. Grants — nothing for anon; authenticated gets exactly the portal
--    surface. Column-level INSERT/UPDATE deliberately omit audit/marker
--    columns (seed_tag, created_at, created_by-style fields stay
--    service-role only) and omit the identity columns from UPDATE so a
--    report can never be retargeted to another student/rombel/author.
-- ===========================================================================

REVOKE ALL ON public.progress_reports FROM anon;
REVOKE ALL ON public.progress_reports FROM authenticated;
GRANT SELECT (id, registration_id, rombel_id, staff_id, period, aspects,
              notes, status, published_at, created_at, updated_at)
    ON public.progress_reports TO authenticated;
GRANT INSERT (registration_id, rombel_id, staff_id, period, aspects, notes,
              status, published_at)
    ON public.progress_reports TO authenticated;
GRANT UPDATE (period, aspects, notes, status, published_at, updated_at)
    ON public.progress_reports TO authenticated;
GRANT DELETE ON public.progress_reports TO authenticated;

-- The service role stays the all-powerful writer (server actions, seeds).
GRANT ALL ON public.progress_reports TO service_role;

-- ---------------------------------------------------------------------------
-- Rollback (manual — removes exactly what this migration added):
--
--   DROP POLICY IF EXISTS "Staff read scoped progress reports" ON public.progress_reports;
--   DROP POLICY IF EXISTS "Parents read published reports for linked children" ON public.progress_reports;
--   DROP POLICY IF EXISTS "Guru create reports for own rombel" ON public.progress_reports;
--   DROP POLICY IF EXISTS "Guru update own-rombel reports" ON public.progress_reports;
--   DROP POLICY IF EXISTS "Guru delete draft reports in own rombel" ON public.progress_reports;
--   DROP TABLE IF EXISTS public.progress_reports;
--   DROP FUNCTION IF EXISTS public.progress_report_aspects_valid(jsonb);
--
-- Indexes, grants and policies above live and die with the table; no
-- pre-existing privileges were touched, so nothing else needs restoring.
-- If the live project accumulated grant drift beyond the documented
-- baseline, snapshot first:
--   SELECT grantee, privilege_type, table_name
--     FROM information_schema.role_table_grants
--    WHERE table_schema='public' AND table_name='progress_reports';
--   SELECT grantee, privilege_type, column_name
--     FROM information_schema.column_privileges
--    WHERE table_schema='public' AND table_name='progress_reports';
-- ---------------------------------------------------------------------------
