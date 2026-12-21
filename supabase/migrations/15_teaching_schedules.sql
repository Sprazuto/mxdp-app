-- Migration: 15_teaching_schedules.sql
-- Description: Weekly teaching schedule (jadwal mengajar) for the /staf
--   portal — a staff↔rombel timetable across Senin–Jumat with a time range
--   and an optional subject/activity per slot.
--
--   ADMIN + KEPALA_SEKOLAH manage every row (read + insert + update +
--   delete). NOTE: this is the first staff surface where KEPALA_SEKOLAH can
--   write — migration 13 kept her read-only over attendance; scheduling is
--   explicitly her operational job, so the write policies name her too.
--
--   GURU reads (a) every row where she is the teacher and (b) every row of
--   rombels she is assigned to — so she sees her own week plus what her
--   colleagues teach in her classes. She cannot write anything.
--
--   Parents / anon: zero access — every policy names
--   public.current_staff_role()/current_staff_id(), both NULL for a parent
--   account, and anon holds no grants at all.
--
-- Table:
--   public.teaching_schedules — one row per (rombel, day, start_time) slot:
--   staff_id (the teacher), rombel_id, day_of_week 1..5 (1=Senin …
--   5=Jumat, ISO weekday), start_time/end_time (end must be later),
--   subject (mapel/aktivitas, nullable), plus the usual audit + seed_tag
--   columns.
--
-- Conflict guard: trigger trg_teaching_schedules_overlap rejects any
-- INSERT/UPDATE that would double-book the SAME guru or the SAME rombel on
-- an overlapping time range the same day (half-open: an 08:00–09:00 slot
-- does not clash with 09:00–10:00). pg_advisory_xact_lock serializes
-- concurrent writers per staff_id/rombel_id so the check cannot race.
-- Two teachers may NOT share one rombel slot — the rombel overlap check
-- already forbids it; the UNIQUE(rombel_id, day_of_week, start_time)
-- constraint additionally gives seeds an idempotent upsert key.
--
-- Column grants: `authenticated` reads only the display columns and writes
-- only the scheduling fields; audit columns (created_at/created_by/
-- updated_by) and seed_tag stay service-role only.
--
-- Idempotent: IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS /
-- repeatable GRANT/REVOKE; re-running is a no-op.
--
-- NOT YET APPLIED — apply remotely via Supabase Management API
--   POST /v1/projects/<ref>/database/query
-- (same method as migrations 03-13 — do not `supabase link`).

-- ===========================================================================
-- 1. Table
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.teaching_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    staff_id UUID NOT NULL REFERENCES public.staff (id) ON DELETE CASCADE,
    rombel_id UUID NOT NULL REFERENCES public.rombel (id) ON DELETE CASCADE,
    day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 5),
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    subject TEXT,
    seed_tag TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES auth.users (id) ON DELETE SET NULL,
    updated_by UUID REFERENCES auth.users (id) ON DELETE SET NULL,
    CONSTRAINT teaching_schedules_time_order CHECK (end_time > start_time),
    CONSTRAINT teaching_schedules_slot UNIQUE (rombel_id, day_of_week, start_time)
);

CREATE INDEX IF NOT EXISTS idx_teaching_schedules_staff
    ON public.teaching_schedules (staff_id, day_of_week, start_time);
CREATE INDEX IF NOT EXISTS idx_teaching_schedules_rombel
    ON public.teaching_schedules (rombel_id, day_of_week, start_time);

ALTER TABLE public.teaching_schedules ENABLE ROW LEVEL SECURITY;

-- ===========================================================================
-- 2. Overlap guard — no double-booking of a guru or a rombel.
-- ===========================================================================

CREATE OR REPLACE FUNCTION public.teaching_schedules_check_overlap()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    /* Serialize writers that touch the same teacher or class — without this
       two concurrent inserts could both pass the EXISTS check. Fixed order
       (staff first, then rombel) keeps the locks deadlock-free. */
    PERFORM pg_advisory_xact_lock(hashtext(NEW.staff_id::text));
    PERFORM pg_advisory_xact_lock(hashtext(NEW.rombel_id::text));

    IF EXISTS (
        SELECT 1
          FROM public.teaching_schedules t
         WHERE t.id IS DISTINCT FROM NEW.id
           AND t.day_of_week = NEW.day_of_week
           AND t.start_time < NEW.end_time
           AND NEW.start_time < t.end_time
           AND (t.staff_id = NEW.staff_id OR t.rombel_id = NEW.rombel_id)
    ) THEN
        IF EXISTS (
            SELECT 1
              FROM public.teaching_schedules t
             WHERE t.id IS DISTINCT FROM NEW.id
               AND t.day_of_week = NEW.day_of_week
               AND t.start_time < NEW.end_time
               AND NEW.start_time < t.end_time
               AND t.rombel_id = NEW.rombel_id
        ) THEN
            RAISE EXCEPTION 'Jadwal bentrok: rombel sudah memiliki jadwal lain pada hari dan jam yang sama.'
                USING ERRCODE = 'check_violation';
        END IF;
        RAISE EXCEPTION 'Jadwal bentrok: guru sudah memiliki jadwal lain pada hari dan jam yang sama.'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_teaching_schedules_overlap ON public.teaching_schedules;
CREATE TRIGGER trg_teaching_schedules_overlap
    BEFORE INSERT OR UPDATE OF staff_id, rombel_id, day_of_week, start_time, end_time
    ON public.teaching_schedules
    FOR EACH ROW
    EXECUTE FUNCTION public.teaching_schedules_check_overlap();

REVOKE ALL ON FUNCTION public.teaching_schedules_check_overlap() FROM public, anon, authenticated;

-- ===========================================================================
-- 3. RLS — leaders manage all; guru reads her own + her rombels' rows.
-- ===========================================================================

DROP POLICY IF EXISTS "Staff read scoped schedules" ON public.teaching_schedules;
CREATE POLICY "Staff read scoped schedules"
    ON public.teaching_schedules
    FOR SELECT
    TO authenticated
    USING (
        public.current_staff_role() IN ('ADMIN', 'KEPALA_SEKOLAH')
        OR staff_id = public.current_staff_id()
        OR rombel_id IN (
            SELECT rt.rombel_id FROM public.rombel_teachers rt
            WHERE rt.staff_id = public.current_staff_id()
        )
    );

DROP POLICY IF EXISTS "Leaders insert schedules" ON public.teaching_schedules;
CREATE POLICY "Leaders insert schedules"
    ON public.teaching_schedules
    FOR INSERT
    TO authenticated
    WITH CHECK (public.current_staff_role() IN ('ADMIN', 'KEPALA_SEKOLAH'));

DROP POLICY IF EXISTS "Leaders update schedules" ON public.teaching_schedules;
CREATE POLICY "Leaders update schedules"
    ON public.teaching_schedules
    FOR UPDATE
    TO authenticated
    USING (public.current_staff_role() IN ('ADMIN', 'KEPALA_SEKOLAH'))
    WITH CHECK (public.current_staff_role() IN ('ADMIN', 'KEPALA_SEKOLAH'));

DROP POLICY IF EXISTS "Leaders delete schedules" ON public.teaching_schedules;
CREATE POLICY "Leaders delete schedules"
    ON public.teaching_schedules
    FOR DELETE
    TO authenticated
    USING (public.current_staff_role() IN ('ADMIN', 'KEPALA_SEKOLAH'));

REVOKE ALL ON public.teaching_schedules FROM anon;
REVOKE ALL ON public.teaching_schedules FROM authenticated;
GRANT SELECT (id, staff_id, rombel_id, day_of_week, start_time, end_time, subject)
    ON public.teaching_schedules TO authenticated;
GRANT INSERT (staff_id, rombel_id, day_of_week, start_time, end_time, subject)
    ON public.teaching_schedules TO authenticated;
GRANT UPDATE (staff_id, rombel_id, day_of_week, start_time, end_time, subject, updated_at)
    ON public.teaching_schedules TO authenticated;
GRANT DELETE ON public.teaching_schedules TO authenticated;

-- ---------------------------------------------------------------------------
-- Rollback (manual — restores the EXACT pre-15 state):
--
--   DROP TABLE IF EXISTS public.teaching_schedules;
--   DROP FUNCTION IF EXISTS public.teaching_schedules_check_overlap();
--
--   - No other table, policy, or grant is touched by this migration.
--   - If grant drift is suspected, snapshot first:
--       SELECT grantee, privilege_type, column_name
--         FROM information_schema.column_privileges
--        WHERE table_schema='public' AND table_name='teaching_schedules';
-- ---------------------------------------------------------------------------
