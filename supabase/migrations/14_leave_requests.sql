-- Migration: 14_leave_requests.sql
-- Description: Staff leave/permission requests (/staf/cuti) — a guru files a
--   CUTI / IZIN / SAKIT request for a date range; a leader (ADMIN or
--   KEPALA_SEKOLAH) approves or rejects it with notes. On approval the
--   requester's staff_attendance rows for every weekday in the range are
--   marked with the matching status (never ALPA, never overwriting a real
--   check-in).
--
-- Table:
--   public.leave_requests — staff_id → public.staff; kind CUTI|IZIN|SAKIT;
--   start_date..end_date (inclusive, ≤ 62 days); free-text reason; optional
--   attachment_url (the school keeps files wherever it already does — this
--   column only carries the link/path, ≤ 500 chars); status
--   PENDING→APPROVED|REJECTED with decided_by (staff.id) + decided_at +
--   decision_notes. The bidirectional CHECK keeps the decision triple
--   all-null while PENDING and all-set once decided — no half-decided row
--   can exist.
--
-- RLS (mirroring the migration-13 model):
--   - Any staff member reads/Creates/Updates/Deletes HER OWN rows, but only
--     while they are PENDING — a decided request is immutable for the owner
--     (withdraw = delete before the decision, re-file = insert a new row).
--   - Leaders read every request. They get NO direct UPDATE policy on
--     purpose: the only write path to decided_* is the SECURITY DEFINER
--     decide_leave_request() RPC, which performs the decision AND the
--     staff_attendance marking in one transaction — a raw PostgREST PATCH
--     can never approve a request without marking the days.
--   - Parents/anon: zero access (current_staff_id()/current_staff_role()
--     return NULL for them; anon holds no grants at all).
--
-- staff_attendance.status CHECK gains 'CUTI' so an approved CUTI marks as
--   CUTI (matching the leave kind 1:1), per the feature spec. The existing
--   self-attendance write policy is unchanged — a staff member could
--   already self-mark SAKIT/IZIN, so allowing CUTI there widens nothing
--   meaningful, while the approved-request path stays the authoritative
--   one.
--
-- Column grants keep seed_tag + audit columns service-role only. INSERT
--   excludes status/decided_* (defaults produce a clean PENDING row);
--   UPDATE covers only the request fields the owner may edit.
--
-- decide_leave_request(p_request_id, p_status, p_notes):
--   SECURITY DEFINER, authenticated-only EXECUTE. Rejects non-leaders
--   (insufficient_privilege), non-pending requests (no_data_found), and any
--   status outside APPROVED/REJECTED. On APPROVED it upserts
--   staff_attendance per WEEKDAY (extract(isodow) < 6 — the school does not
--   operate Sat/Sun) with status = the leave kind; ON CONFLICT it rewrites
--   only rows that have no check_in_at, so a recorded presence is never
--   silently overwritten. Returns jsonb {id, status, days_marked}.
--
-- Idempotent: IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS /
--   repeatable GRANT/REVOKE; re-running is a no-op.
--
-- NOT YET APPLIED — apply remotely via Supabase Management API
--   POST /v1/projects/<ref>/database/query
-- (same method as migrations 03-13 — do not `supabase link`).

-- ===========================================================================
-- 1. Table
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.leave_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    staff_id UUID NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('CUTI', 'IZIN', 'SAKIT')),
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
    attachment_url TEXT
        CHECK (attachment_url IS NULL OR char_length(attachment_url) <= 500),
    status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    decided_by UUID REFERENCES public.staff(id) ON DELETE SET NULL,
    decided_at TIMESTAMPTZ,
    decision_notes TEXT
        CHECK (decision_notes IS NULL OR char_length(decision_notes) <= 1000),
    seed_tag TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    CHECK (end_date >= start_date AND end_date - start_date <= 62),
    CHECK (
        (status = 'PENDING' AND decided_by IS NULL AND decided_at IS NULL)
        OR (status <> 'PENDING' AND decided_by IS NOT NULL AND decided_at IS NOT NULL)
    )
);
CREATE INDEX IF NOT EXISTS idx_leave_requests_staff
    ON public.leave_requests (staff_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_leave_requests_pending
    ON public.leave_requests (created_at) WHERE status = 'PENDING';
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;

-- ===========================================================================
-- 2. staff_attendance — 'CUTI' joins the status enum so an approved cuti
--    marks 1:1 (never ALPA). Constraint name is the Postgres default for
--    the inline CHECK added in migration 13.
-- ===========================================================================

ALTER TABLE public.staff_attendance
    DROP CONSTRAINT IF EXISTS staff_attendance_status_check;
ALTER TABLE public.staff_attendance
    ADD CONSTRAINT staff_attendance_status_check
    CHECK (status IN ('HADIR', 'SAKIT', 'IZIN', 'CUTI'));

-- ===========================================================================
-- 3. RLS — owner CRUD while PENDING; leaders read all, decide via RPC.
-- ===========================================================================

DROP POLICY IF EXISTS "Staff read own leave; leaders read all" ON public.leave_requests;
CREATE POLICY "Staff read own leave; leaders read all"
    ON public.leave_requests
    FOR SELECT
    TO authenticated
    USING (
        staff_id = public.current_staff_id()
        OR public.current_staff_role() IN ('ADMIN', 'KEPALA_SEKOLAH')
    );

DROP POLICY IF EXISTS "Staff file own leave request" ON public.leave_requests;
CREATE POLICY "Staff file own leave request"
    ON public.leave_requests
    FOR INSERT
    TO authenticated
    WITH CHECK (
        staff_id = public.current_staff_id()
        AND status = 'PENDING'
        AND decided_by IS NULL
        AND decided_at IS NULL
    );

DROP POLICY IF EXISTS "Staff edit own pending request" ON public.leave_requests;
CREATE POLICY "Staff edit own pending request"
    ON public.leave_requests
    FOR UPDATE
    TO authenticated
    USING (staff_id = public.current_staff_id() AND status = 'PENDING')
    WITH CHECK (
        staff_id = public.current_staff_id()
        AND status = 'PENDING'
        AND decided_by IS NULL
        AND decided_at IS NULL
    );

DROP POLICY IF EXISTS "Staff withdraw own pending request" ON public.leave_requests;
CREATE POLICY "Staff withdraw own pending request"
    ON public.leave_requests
    FOR DELETE
    TO authenticated
    USING (staff_id = public.current_staff_id() AND status = 'PENDING');

REVOKE ALL ON public.leave_requests FROM anon;
REVOKE ALL ON public.leave_requests FROM authenticated;
GRANT SELECT (id, staff_id, kind, start_date, end_date, reason,
              attachment_url, status, decided_by, decided_at, decision_notes,
              created_at, updated_at)
    ON public.leave_requests TO authenticated;
GRANT INSERT (staff_id, kind, start_date, end_date, reason, attachment_url)
    ON public.leave_requests TO authenticated;
GRANT UPDATE (kind, start_date, end_date, reason, attachment_url, updated_at)
    ON public.leave_requests TO authenticated;
GRANT DELETE ON public.leave_requests TO authenticated;

-- ===========================================================================
-- 4. decide_leave_request() — the ONLY path to APPROVED/REJECTED (see
--    header). SECURITY DEFINER so it can also upsert the requester's
--    staff_attendance rows, which the caller has no direct grant on.
-- ===========================================================================

CREATE OR REPLACE FUNCTION public.decide_leave_request(
    p_request_id UUID,
    p_status TEXT,
    p_notes TEXT DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_role TEXT := public.current_staff_role();
    v_decider UUID := public.current_staff_id();
    v_req public.leave_requests%ROWTYPE;
    v_status TEXT := upper(btrim(COALESCE(p_status, '')));
    v_notes TEXT := nullif(btrim(COALESCE(p_notes, '')), '');
    v_day DATE;
    v_marked INT := 0;
    v_rows INT;
BEGIN
    IF v_role IS NULL OR v_role NOT IN ('ADMIN', 'KEPALA_SEKOLAH') THEN
        RAISE EXCEPTION 'hanya admin atau kepala sekolah yang dapat memutuskan pengajuan'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v_status NOT IN ('APPROVED', 'REJECTED') THEN
        RAISE EXCEPTION 'status keputusan tidak valid'
            USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF v_notes IS NOT NULL AND char_length(v_notes) > 1000 THEN
        RAISE EXCEPTION 'catatan keputusan maksimal 1000 karakter'
            USING ERRCODE = 'string_data_right_truncation';
    END IF;

    UPDATE public.leave_requests lr
       SET status = v_status,
           decided_by = v_decider,
           decided_at = NOW(),
           decision_notes = v_notes,
           updated_at = NOW()
     WHERE lr.id = p_request_id
       AND lr.status = 'PENDING'
    RETURNING lr.* INTO v_req;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'pengajuan tidak ditemukan atau sudah diputuskan'
            USING ERRCODE = 'no_data_found';
    END IF;

    IF v_status = 'APPROVED' THEN
        v_day := v_req.start_date;
        WHILE v_day <= v_req.end_date LOOP
            IF extract(isodow FROM v_day) < 6 THEN
                INSERT INTO public.staff_attendance
                    (staff_id, work_date, status, notes)
                VALUES (
                    v_req.staff_id, v_day, v_req.kind,
                    'Pengajuan ' || lower(v_req.kind) || ' disetujui'
                )
                ON CONFLICT (staff_id, work_date) DO UPDATE
                    SET status = EXCLUDED.status,
                        notes = EXCLUDED.notes,
                        updated_at = NOW()
                    WHERE public.staff_attendance.check_in_at IS NULL;
                GET DIAGNOSTICS v_rows = ROW_COUNT;
                v_marked := v_marked + v_rows;
            END IF;
            v_day := v_day + 1;
        END LOOP;
    END IF;

    RETURN jsonb_build_object(
        'id', v_req.id,
        'status', v_req.status,
        'staff_id', v_req.staff_id,
        'decided_by', v_req.decided_by,
        'decided_at', v_req.decided_at,
        'days_marked', v_marked
    );
END;
$$;

REVOKE ALL ON FUNCTION public.decide_leave_request(UUID, TEXT, TEXT)
    FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.decide_leave_request(UUID, TEXT, TEXT)
    TO authenticated;

-- ---------------------------------------------------------------------------
-- Rollback (manual — restores the EXACT pre-14 state):
--
--   DROP FUNCTION IF EXISTS public.decide_leave_request(UUID, TEXT, TEXT);
--   DROP TABLE IF EXISTS public.leave_requests;
--   ALTER TABLE public.staff_attendance
--       DROP CONSTRAINT IF EXISTS staff_attendance_status_check;
--   -- NB: if any staff_attendance row already carries status='CUTI',
--   -- re-map or delete those rows BEFORE re-adding the 3-value check:
--   --   UPDATE public.staff_attendance SET status='IZIN' WHERE status='CUTI';
--   ALTER TABLE public.staff_attendance
--       ADD CONSTRAINT staff_attendance_status_check
--       CHECK (status IN ('HADIR', 'SAKIT', 'IZIN'));
--
--   - Migration-13 policies/grants on staff_attendance are untouched and
--     need no restore.
--   - Grant-drift snapshot, if needed:
--       SELECT grantee, privilege_type, column_name
--         FROM information_schema.column_privileges
--        WHERE table_schema='public' AND table_name='leave_requests';
-- ---------------------------------------------------------------------------
