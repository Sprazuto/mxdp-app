-- Migration: 13_staff_roles_and_attendance.sql
-- Description: Role-based internal staff portal (/staf) — staff directory
--   with roles, rombel (class groups) with guru↔rombel assignment, student
--   rombel scoping on registrations, and daily staff self-attendance.
--
-- Roles (uppercase TEXT + CHECK, matching the codebase's enum style):
--   ADMIN           — operational administrator; reads everything the portal
--                     surfaces. The existing /admin gate (ADMIN_EMAILS env +
--                     service-role reads) is untouched and still works; a
--                     staff row with this role additionally lets the account
--                     use /staf through the RLS path.
--   KEPALA_SEKOLAH  — school head; READ-ONLY over the whole school (all
--                     students regardless of rombel, all staff attendance,
--                     operational summary). No write policies: she observes,
--                     she does not record.
--   GURU            — teacher; sees ONLY her assigned rombel(s): those
--                     rombels' students and their attendance rows, which she
--                     may INSERT/UPDATE (recorded_by/updated_by forced to
--                     auth.uid() by WITH CHECK). She sees her own staff row,
--                     her own assignments, and her own self-attendance — never
--                     another teacher's rows or an unassigned class.
--
-- Parents are unchanged in behaviour: every new policy names
-- public.current_staff_role(), which returns NULL for a parent account, so
-- no new row becomes visible or writable to them. The only column-grant
-- widening below adds columns to `authenticated` on registrations — parents
-- can then read those columns of rows they already own (their own name,
-- phone, child's dob/gender/rombel — data they supplied). Row scoping is
-- untouched.
--
-- Tables:
--   public.staff             — directory; user_id links to auth.users (NULL
--                              while an account is not yet issued).
--   public.rombel            — class groups (5 seeded for the live client).
--   public.rombel_teachers   — guru↔rombel assignment; is_homeroom marks the
--                              wali kelas. Only GURU rows belong here.
--   public.staff_attendance  — one row per staff per work_date: check-in /
--                              check-out timestamps, or status SAKIT/IZIN
--                              with a note instead of a check-in.
--   registrations            — + rombel_id (nullable, SET NULL on rombel
--                              delete; existing rows stay unassigned) and
--                              + seed_tag (internal cleanup marker).
--   attendance_entries       — + seed_tag (same marker purpose; lets seeded
--                              demo rows be cleaned even when they are not
--                              reachable through a seeded registration).
--
-- seed_tag is deliberately NOT granted to `authenticated` anywhere: it is an
-- internal housekeeping column, invisible in every client payload.
--
-- RLS helpers (SECURITY DEFINER so the staff SELECT policy can call them
-- without infinite recursion — they run as the table owner and bypass RLS;
-- search_path pinned like the migration-08 trigger functions):
--   public.current_staff_id()   — staff.id of the caller, NULL otherwise.
--   public.current_staff_role() — 'ADMIN'|'KEPALA_SEKOLAH'|'GURU', NULL else.
-- Only ACTIVE staff resolve — deactivating a row instantly cuts all access.
--
-- Read surfaces stay narrow via column grants; audit columns (created_by,
-- updated_by, created_at on staff tables) and seed_tag stay service-role
-- only. Writes for the public roles are exactly: GURU → attendance_entries
-- (own rombel) and any staff → staff_attendance (own row). All other writes
-- remain service-role behind requireStaff()/requireAdmin().
--
-- staff_ops_summary() is a SECURITY DEFINER aggregate RPC for the leader
-- dashboard: it returns COUNTS ONLY (students, open inquiries/leads,
-- pending+verified registrations, unpaid invoices, today's staff presence).
-- Leaders therefore get the operational numbers WITHOUT gaining row-level
-- read access on inquiries/invoices — those tables keep zero
-- authenticated-row visibility.
--
-- Idempotent: IF NOT EXISTS / ADD COLUMN IF NOT EXISTS / CREATE OR REPLACE /
-- DROP POLICY IF EXISTS and repeatable GRANT/REVOKE; re-running is a no-op.
--
-- NOT YET APPLIED — apply remotely via Supabase Management API
--   POST /v1/projects/<ref>/database/query
-- (same method as migrations 03-12 — do not `supabase link`).

-- ===========================================================================
-- 1. Tables
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.staff (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('ADMIN', 'KEPALA_SEKOLAH', 'GURU')),
    phone TEXT,
    position TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    seed_tag TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_staff_user ON public.staff (user_id);
CREATE INDEX IF NOT EXISTS idx_staff_role ON public.staff (role) WHERE is_active;
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.rombel (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    program TEXT,
    academic_year TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    seed_tag TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.rombel ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.rombel_teachers (
    rombel_id UUID NOT NULL REFERENCES public.rombel(id) ON DELETE CASCADE,
    staff_id UUID NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
    is_homeroom BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (rombel_id, staff_id)
);
CREATE INDEX IF NOT EXISTS idx_rombel_teachers_staff
    ON public.rombel_teachers (staff_id);
ALTER TABLE public.rombel_teachers ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.staff_attendance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    staff_id UUID NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
    work_date DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'HADIR' CHECK (status IN ('HADIR', 'SAKIT', 'IZIN')),
    check_in_at TIMESTAMPTZ,
    check_out_at TIMESTAMPTZ,
    notes TEXT CHECK (notes IS NULL OR char_length(notes) <= 1000),
    seed_tag TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (staff_id, work_date)
);
CREATE INDEX IF NOT EXISTS idx_staff_attendance_date
    ON public.staff_attendance (work_date DESC);
ALTER TABLE public.staff_attendance ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.registrations
    ADD COLUMN IF NOT EXISTS rombel_id UUID REFERENCES public.rombel(id) ON DELETE SET NULL;
ALTER TABLE public.registrations
    ADD COLUMN IF NOT EXISTS seed_tag TEXT;
CREATE INDEX IF NOT EXISTS idx_registrations_rombel
    ON public.registrations (rombel_id) WHERE rombel_id IS NOT NULL;

ALTER TABLE public.attendance_entries
    ADD COLUMN IF NOT EXISTS seed_tag TEXT;

-- ===========================================================================
-- 2. RLS helper functions (SECURITY DEFINER — see header)
-- ===========================================================================

CREATE OR REPLACE FUNCTION public.current_staff_id()
RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT s.id FROM public.staff s
    WHERE s.user_id = auth.uid() AND s.is_active
    LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.current_staff_role()
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT s.role FROM public.staff s
    WHERE s.user_id = auth.uid() AND s.is_active
    LIMIT 1
$$;

REVOKE ALL ON FUNCTION public.current_staff_id() FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.current_staff_role() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.current_staff_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_staff_role() TO authenticated;

-- ===========================================================================
-- 3. staff — directory; own row for every staff member, full directory for
--    leaders (they need it for the attendance recap).
-- ===========================================================================

DROP POLICY IF EXISTS "Staff read own row; leaders read directory" ON public.staff;
CREATE POLICY "Staff read own row; leaders read directory"
    ON public.staff
    FOR SELECT
    TO authenticated
    USING (
        user_id = auth.uid()
        OR public.current_staff_role() IN ('ADMIN', 'KEPALA_SEKOLAH')
    );

REVOKE ALL ON public.staff FROM anon;
REVOKE ALL ON public.staff FROM authenticated;
-- user_id must be granted: the app's own-row filter (and the policy's
-- USING clause) reference it; Postgres column privileges cover qual cols.
GRANT SELECT (id, user_id, full_name, role, phone, position, is_active)
    ON public.staff TO authenticated;

-- ===========================================================================
-- 4. rombel + rombel_teachers — leaders see all; guru sees her assignments.
-- ===========================================================================

DROP POLICY IF EXISTS "Staff read scoped rombel" ON public.rombel;
CREATE POLICY "Staff read scoped rombel"
    ON public.rombel
    FOR SELECT
    TO authenticated
    USING (
        public.current_staff_role() IN ('ADMIN', 'KEPALA_SEKOLAH')
        OR EXISTS (
            SELECT 1 FROM public.rombel_teachers rt
            WHERE rt.rombel_id = rombel.id
              AND rt.staff_id = public.current_staff_id()
        )
    );

DROP POLICY IF EXISTS "Staff read own assignments; leaders read all" ON public.rombel_teachers;
CREATE POLICY "Staff read own assignments; leaders read all"
    ON public.rombel_teachers
    FOR SELECT
    TO authenticated
    USING (
        staff_id = public.current_staff_id()
        OR public.current_staff_role() IN ('ADMIN', 'KEPALA_SEKOLAH')
    );

REVOKE ALL ON public.rombel FROM anon;
REVOKE ALL ON public.rombel FROM authenticated;
GRANT SELECT (id, name, program, academic_year, is_active)
    ON public.rombel TO authenticated;

REVOKE ALL ON public.rombel_teachers FROM anon;
REVOKE ALL ON public.rombel_teachers FROM authenticated;
GRANT SELECT (rombel_id, staff_id, is_homeroom)
    ON public.rombel_teachers TO authenticated;

-- ===========================================================================
-- 5. registrations — ADDITIVE staff policy; the parent policy from migration
--    07 is untouched (policies OR together). Leaders read all rows; guru
--    reads only rows whose rombel_id is one of her assignments (unassigned
--    students stay invisible to her).
-- ===========================================================================

DROP POLICY IF EXISTS "Staff read scoped registrations" ON public.registrations;
CREATE POLICY "Staff read scoped registrations"
    ON public.registrations
    FOR SELECT
    TO authenticated
    USING (
        public.current_staff_role() IN ('ADMIN', 'KEPALA_SEKOLAH')
        OR (
            public.current_staff_role() = 'GURU'
            AND rombel_id IN (
                SELECT rt.rombel_id FROM public.rombel_teachers rt
                WHERE rt.staff_id = public.current_staff_id()
            )
        )
    );

-- Column widening for the staff surfaces (rombel membership + the brief
-- profile fields /staf/siswa renders). Grant is additive — it does not
-- remove the migration-07 set. Row scoping is unchanged: parents still see
-- only their own linked rows (the widened columns of their OWN record),
-- guru only her rombel's students, non-staff authenticated nothing.
GRANT SELECT (parent_name, parent_phone, child_dob, gender, rombel_id)
    ON public.registrations TO authenticated;

-- ===========================================================================
-- 6. attendance_entries — leaders read all; guru reads/writes her rombel's
--    rows. The audit columns recorded_by/updated_by are forced to
--    auth.uid() in WITH CHECK so a crafted write cannot forge authorship.
--    DELETE stays service-role only.
-- ===========================================================================

DROP POLICY IF EXISTS "Staff read scoped attendance" ON public.attendance_entries;
CREATE POLICY "Staff read scoped attendance"
    ON public.attendance_entries
    FOR SELECT
    TO authenticated
    USING (
        public.current_staff_role() IN ('ADMIN', 'KEPALA_SEKOLAH')
        OR (
            public.current_staff_role() = 'GURU'
            AND registration_id IN (
                SELECT r.id FROM public.registrations r
                WHERE r.rombel_id IN (
                    SELECT rt.rombel_id FROM public.rombel_teachers rt
                    WHERE rt.staff_id = public.current_staff_id()
                )
            )
        )
    );

DROP POLICY IF EXISTS "Guru record own-class attendance" ON public.attendance_entries;
CREATE POLICY "Guru record own-class attendance"
    ON public.attendance_entries
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.current_staff_role() = 'GURU'
        AND recorded_by = auth.uid()
        AND updated_by = auth.uid()
        AND registration_id IN (
            SELECT r.id FROM public.registrations r
            WHERE r.rombel_id IN (
                SELECT rt.rombel_id FROM public.rombel_teachers rt
                WHERE rt.staff_id = public.current_staff_id()
            )
        )
    );

DROP POLICY IF EXISTS "Guru update own-class attendance" ON public.attendance_entries;
CREATE POLICY "Guru update own-class attendance"
    ON public.attendance_entries
    FOR UPDATE
    TO authenticated
    USING (
        public.current_staff_role() = 'GURU'
        AND registration_id IN (
            SELECT r.id FROM public.registrations r
            WHERE r.rombel_id IN (
                SELECT rt.rombel_id FROM public.rombel_teachers rt
                WHERE rt.staff_id = public.current_staff_id()
            )
        )
    )
    WITH CHECK (
        public.current_staff_role() = 'GURU'
        AND updated_by = auth.uid()
        AND registration_id IN (
            SELECT r.id FROM public.registrations r
            WHERE r.rombel_id IN (
                SELECT rt.rombel_id FROM public.rombel_teachers rt
                WHERE rt.staff_id = public.current_staff_id()
            )
        )
    );

GRANT INSERT (registration_id, attendance_date, session, status, notes,
              recorded_by, updated_by)
    ON public.attendance_entries TO authenticated;
GRANT UPDATE (status, notes, updated_at, updated_by)
    ON public.attendance_entries TO authenticated;

-- ===========================================================================
-- 7. staff_attendance — self check-in/out only; leaders read everyone.
-- ===========================================================================

DROP POLICY IF EXISTS "Staff read own attendance; leaders read all" ON public.staff_attendance;
CREATE POLICY "Staff read own attendance; leaders read all"
    ON public.staff_attendance
    FOR SELECT
    TO authenticated
    USING (
        staff_id = public.current_staff_id()
        OR public.current_staff_role() IN ('ADMIN', 'KEPALA_SEKOLAH')
    );

DROP POLICY IF EXISTS "Staff check in self" ON public.staff_attendance;
CREATE POLICY "Staff check in self"
    ON public.staff_attendance
    FOR INSERT
    TO authenticated
    WITH CHECK (staff_id = public.current_staff_id());

DROP POLICY IF EXISTS "Staff update self attendance" ON public.staff_attendance;
CREATE POLICY "Staff update self attendance"
    ON public.staff_attendance
    FOR UPDATE
    TO authenticated
    USING (staff_id = public.current_staff_id())
    WITH CHECK (staff_id = public.current_staff_id());

REVOKE ALL ON public.staff_attendance FROM anon;
REVOKE ALL ON public.staff_attendance FROM authenticated;
GRANT SELECT (id, staff_id, work_date, status, check_in_at, check_out_at, notes)
    ON public.staff_attendance TO authenticated;
GRANT INSERT (staff_id, work_date, status, check_in_at, notes)
    ON public.staff_attendance TO authenticated;
GRANT UPDATE (status, check_in_at, check_out_at, notes, updated_at)
    ON public.staff_attendance TO authenticated;

-- ===========================================================================
-- 8. staff_ops_summary() — leader-only aggregate counts (SECURITY DEFINER;
--    returns zero rows for anyone else, so PostgREST answers with no data).
--    Lets /staf show the operational summary without any authenticated row
--    access on inquiries/invoices.
-- ===========================================================================

CREATE OR REPLACE FUNCTION public.staff_ops_summary()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT jsonb_build_object(
        'students_accepted',
            (SELECT count(*) FROM public.registrations r
             WHERE r.status = 'ACCEPTED'),
        'students_assigned_rombel',
            (SELECT count(*) FROM public.registrations r
             WHERE r.status = 'ACCEPTED' AND r.rombel_id IS NOT NULL),
        'registrations_pending',
            (SELECT count(*) FROM public.registrations r WHERE r.status = 'PENDING'),
        'registrations_verified',
            (SELECT count(*) FROM public.registrations r WHERE r.status = 'VERIFIED'),
        'inquiries_open',
            (SELECT count(*) FROM public.inquiries i WHERE i.status <> 'CLOSED'),
        'inquiries_new',
            (SELECT count(*) FROM public.inquiries i WHERE i.status = 'NEW'),
        'invoices_sent',
            (SELECT count(*) FROM public.invoices i WHERE i.status = 'SENT'),
        'invoices_paid',
            (SELECT count(*) FROM public.invoices i WHERE i.status = 'PAID'),
        'invoices_outstanding_idr',
            (SELECT COALESCE(SUM(i.amount_idr - COALESCE(p.paid, 0)), 0)
               FROM public.invoices i
               LEFT JOIN (
                   SELECT invoice_id, SUM(amount_idr) AS paid
                     FROM public.invoice_payments GROUP BY invoice_id
               ) p ON p.invoice_id = i.id
              WHERE i.status IN ('SENT', 'PAID')),
        'staff_active',
            (SELECT count(*) FROM public.staff s WHERE s.is_active),
        'staff_present_today',
            (SELECT count(*) FROM public.staff_attendance a
             WHERE a.work_date = CURRENT_DATE AND a.status = 'HADIR')
    )
    WHERE public.current_staff_role() IN ('ADMIN', 'KEPALA_SEKOLAH')
$$;

REVOKE ALL ON FUNCTION public.staff_ops_summary() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_ops_summary() TO authenticated;

-- ===========================================================================
-- 9. Grants on the seed-marker columns: seed_tag stays service-role only on
--    every table (no GRANT issued — PostgREST as `authenticated`/`anon`
--    cannot even name it in a filter or projection).
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Rollback (manual — restores the EXACT pre-13 state):
--
--   DROP POLICY IF EXISTS "Staff read scoped registrations" ON public.registrations;
--   DROP POLICY IF EXISTS "Staff read scoped attendance" ON public.attendance_entries;
--   DROP POLICY IF EXISTS "Guru record own-class attendance" ON public.attendance_entries;
--   DROP POLICY IF EXISTS "Guru update own-class attendance" ON public.attendance_entries;
--   REVOKE INSERT (registration_id, attendance_date, session, status, notes,
--                recorded_by, updated_by)
--       ON public.attendance_entries FROM authenticated;
--   REVOKE UPDATE (status, notes, updated_at, updated_by)
--       ON public.attendance_entries FROM authenticated;
--   REVOKE SELECT (parent_name, parent_phone, child_dob, gender, rombel_id)
--       ON public.registrations FROM authenticated;
--   DROP FUNCTION IF EXISTS public.staff_ops_summary();
--   DROP FUNCTION IF EXISTS public.current_staff_role();
--   DROP FUNCTION IF EXISTS public.current_staff_id();
--   ALTER TABLE public.attendance_entries DROP COLUMN IF EXISTS seed_tag;
--   ALTER TABLE public.registrations DROP COLUMN IF EXISTS rombel_id;
--   ALTER TABLE public.registrations DROP COLUMN IF EXISTS seed_tag;
--   DROP TABLE IF EXISTS public.staff_attendance;
--   DROP TABLE IF EXISTS public.rombel_teachers;
--   DROP TABLE IF EXISTS public.rombel;
--   DROP TABLE IF EXISTS public.staff;
--
--   - The migration-07 parent policy and column grant on registrations are
--     NOT touched by this migration and must not be touched in rollback.
--   - If the live project accumulated grant drift beyond the documented
--     baseline, snapshot first:
--       SELECT grantee, privilege_type, table_name
--         FROM information_schema.role_table_grants
--        WHERE table_schema='public' AND table_name IN
--              ('staff','rombel','rombel_teachers','staff_attendance',
--               'registrations','attendance_entries');
--       SELECT grantee, privilege_type, column_name
--         FROM information_schema.column_privileges
--        WHERE table_schema='public' AND table_name IN
--              ('staff','rombel','rombel_teachers','staff_attendance',
--               'registrations','attendance_entries');
-- ---------------------------------------------------------------------------
