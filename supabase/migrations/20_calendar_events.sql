-- Migration: 20_calendar_events.sql
-- Description: Academic calendar + activity agenda (kalender akademik dan
--   agenda kegiatan) shared across three surfaces: the staff portal
--   (/staf/agenda, manage), the public site (/agenda, upcoming agenda in the
--   house pastel style), and the parent dashboard (/dasbor, every relevant
--   agenda for the signed-in family).
--
-- Table:
--   public.calendar_events — one row per calendar entry: title, kind
--     (LIBUR holiday / KEGIATAN activity / UJIAN assessment / LAINNYA other),
--     an inclusive date range start_date..end_date, optional description,
--     is_public (shown on the anonymous public site), and optional rombel_id
--     scoping the entry to one class group (NULL = school-wide).
--     rombel_id uses ON DELETE CASCADE: a class-scoped entry whose rombel is
--     removed goes away with it rather than silently widening to the whole
--     school.
--
-- RLS read model:
--   anon        — rows with is_public = TRUE only; nothing else.
--   staff       — every active staff role reads ALL rows (they manage the
--                 calendar, so they see drafts/internal items too).
--   parents     — every RELEVANT row: public ones, school-wide ones
--                 (rombel_id IS NULL), and rows scoped to a rombel one of
--                 their linked registrations belongs to (registration_parents
--                 → registrations.rombel_id). A parent account with no linked
--                 registration still sees public + school-wide entries.
--   Writes (INSERT/UPDATE/DELETE) — every active staff role
--                 (ADMIN/KEPALA_SEKOLAH/GURU): the brief names staf, admin,
--                 and kepsek as managers; a guru owns her rombel's agenda
--                 items in day-to-day practice. Non-staff authenticated
--                 (parents) and anon hold no write policy and no write
--                 grants.
--
-- public.calendar_agenda() is a SECURITY DEFINER read RPC for the three
-- display surfaces — it mirrors the SELECT policies above and joins the
-- rombel name, which neither anon nor parent callers may read through the
-- rombel table's own (staff-only) policies. Returns public rows only for
-- anon callers, the relevant set for parents, everything for staff.
--
-- Column grants: `authenticated` reads the display columns and writes the
-- editorial fields; `anon` reads display columns only. Audit columns
-- (created_at/created_by/updated_by) and seed_tag stay service-role only —
-- the same housekeeping contract as migrations 13-17.
--
-- Idempotent: IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS and
-- repeatable GRANT/REVOKE; re-running is a no-op.
--
-- NOT YET APPLIED — apply remotely via Supabase Management API
--   POST /v1/projects/<ref>/database/query
-- (same method as migrations 03-17 — do not `supabase link`).

-- ===========================================================================
-- 1. Table
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.calendar_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('LIBUR', 'KEGIATAN', 'UJIAN', 'LAINNYA')),
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    description TEXT,
    is_public BOOLEAN NOT NULL DEFAULT TRUE,
    rombel_id UUID REFERENCES public.rombel (id) ON DELETE CASCADE,
    seed_tag TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES auth.users (id) ON DELETE SET NULL,
    updated_by UUID REFERENCES auth.users (id) ON DELETE SET NULL,
    CHECK (char_length(title) BETWEEN 1 AND 200),
    CHECK (end_date >= start_date),
    CHECK (description IS NULL OR char_length(description) <= 5000)
);

-- The public site sorts upcoming entries by start_date; parents + staff
-- filter on the same columns the policies test.
CREATE INDEX IF NOT EXISTS idx_calendar_events_start
    ON public.calendar_events (start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_calendar_events_rombel
    ON public.calendar_events (rombel_id) WHERE rombel_id IS NOT NULL;

ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;

-- ===========================================================================
-- 2. Policies — read
-- ===========================================================================

-- Anonymous visitors (the public site) see public entries only.
DROP POLICY IF EXISTS "Anon read public calendar events" ON public.calendar_events;
CREATE POLICY "Anon read public calendar events"
    ON public.calendar_events
    FOR SELECT
    TO anon
    USING (is_public);

-- Signed-in callers: staff read everything; everyone else (parents) reads
-- the relevant set — public rows, school-wide rows, and rows scoped to a
-- rombel one of their linked registrations sits in.
DROP POLICY IF EXISTS "Staff and parents read calendar events" ON public.calendar_events;
CREATE POLICY "Staff and parents read calendar events"
    ON public.calendar_events
    FOR SELECT
    TO authenticated
    USING (
        public.current_staff_role() IS NOT NULL
        OR is_public
        OR rombel_id IS NULL
        OR rombel_id IN (
            SELECT r.rombel_id
              FROM public.registrations r
              JOIN public.registration_parents rp
                ON rp.registration_id = r.id
             WHERE rp.parent_user_id = auth.uid()
               AND r.rombel_id IS NOT NULL
        )
    );

-- ===========================================================================
-- 3. Policies — write (every active staff role)
-- ===========================================================================

DROP POLICY IF EXISTS "Staff create calendar events" ON public.calendar_events;
CREATE POLICY "Staff create calendar events"
    ON public.calendar_events
    FOR INSERT
    TO authenticated
    WITH CHECK (public.current_staff_role() IS NOT NULL);

DROP POLICY IF EXISTS "Staff update calendar events" ON public.calendar_events;
CREATE POLICY "Staff update calendar events"
    ON public.calendar_events
    FOR UPDATE
    TO authenticated
    USING (public.current_staff_role() IS NOT NULL)
    WITH CHECK (public.current_staff_role() IS NOT NULL);

DROP POLICY IF EXISTS "Staff delete calendar events" ON public.calendar_events;
CREATE POLICY "Staff delete calendar events"
    ON public.calendar_events
    FOR DELETE
    TO authenticated
    USING (public.current_staff_role() IS NOT NULL);

-- ===========================================================================
-- 4. Grants — anon reads display columns; authenticated additionally gets
--    the editorial write set. Audit columns and seed_tag are not granted.
-- ===========================================================================

REVOKE ALL ON public.calendar_events FROM anon;
REVOKE ALL ON public.calendar_events FROM authenticated;

GRANT SELECT (id, title, kind, start_date, end_date, description, is_public,
              rombel_id)
    ON public.calendar_events TO anon;

GRANT SELECT (id, title, kind, start_date, end_date, description, is_public,
              rombel_id)
    ON public.calendar_events TO authenticated;
GRANT INSERT (title, kind, start_date, end_date, description, is_public,
              rombel_id)
    ON public.calendar_events TO authenticated;
GRANT UPDATE (title, kind, start_date, end_date, description, is_public,
              rombel_id, updated_at)
    ON public.calendar_events TO authenticated;
GRANT DELETE ON public.calendar_events TO authenticated;

-- ===========================================================================
-- 5. calendar_agenda() — the display projection every audience calls:
--    the caller's visible events WITH the rombel name. SECURITY DEFINER so
--    the rombel join is not subject to the caller's rombel visibility
--    (anon and parents hold no rombel table grant at all). Row scoping is
--    the same logic as the SELECT policies — kept in lockstep so the RPC
--    can never leak past the table boundary.
-- ===========================================================================

CREATE OR REPLACE FUNCTION public.calendar_agenda()
RETURNS TABLE (
    id UUID,
    title TEXT,
    kind TEXT,
    start_date DATE,
    end_date DATE,
    description TEXT,
    is_public BOOLEAN,
    rombel_id UUID,
    rombel_name TEXT
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT e.id, e.title, e.kind, e.start_date, e.end_date, e.description,
           e.is_public, e.rombel_id, r.name
      FROM public.calendar_events e
      LEFT JOIN public.rombel r ON r.id = e.rombel_id
     WHERE (
               auth.uid() IS NULL
               AND e.is_public
           )
        OR public.current_staff_role() IS NOT NULL
        OR (
               auth.uid() IS NOT NULL
               AND (
                       e.is_public
                       OR e.rombel_id IS NULL
                       OR e.rombel_id IN (
                              SELECT reg.rombel_id
                                FROM public.registrations reg
                                JOIN public.registration_parents rp
                                  ON rp.registration_id = reg.id
                               WHERE rp.parent_user_id = auth.uid()
                                 AND reg.rombel_id IS NOT NULL
                          )
                   )
           )
     ORDER BY e.start_date, e.end_date, e.title
$$;

REVOKE ALL ON FUNCTION public.calendar_agenda() FROM public;
GRANT EXECUTE ON FUNCTION public.calendar_agenda() TO anon, authenticated;

-- ===========================================================================
-- 6. seed_tag stays service-role only (no GRANT issued) — same housekeeping
--    contract as migrations 13-17.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Rollback (manual — restores the EXACT pre-20 state):
--
--   DROP FUNCTION IF EXISTS public.calendar_agenda();
--   DROP TABLE IF EXISTS public.calendar_events;
--
--   No policies, grants, or columns on pre-existing tables are touched by
--   this migration, so nothing else needs reverting.
-- ---------------------------------------------------------------------------
