-- Migration: 17_staff_announcements.sql
-- Description: Internal announcement board for the staff portal (/staf).
--   Kepala sekolah + admin publish and manage announcements; every active
--   staff member reads the live feed; parents and anon get zero access.
--
-- Table:
--   public.staff_announcements — one row per announcement. author_staff_id
--     links to the staff directory (NULL when the admin-fallback account
--     posts — it has no staff row). `pinned` floats an item to the top of
--     the board; `published_at` allows scheduling (a future timestamp hides
--     the item from non-leaders until it goes live); `expires_at` is an
--     optional end-of-life after which the item drops off the board.
--
-- RLS:
--   SELECT  — leaders read ALL rows (they manage scheduled/expired items);
--             every active staff role reads rows inside the live window
--             (published_at <= now() AND not expired). Policies OR together.
--   INSERT  — leaders only; author_staff_id is forced to the caller's own
--             staff.id and created_by/updated_by to auth.uid(), so a crafted
--             write cannot forge authorship.
--   UPDATE  — leaders only; updated_by forced to auth.uid().
--   DELETE  — leaders only.
--   Parents/anon: current_staff_role() returns NULL for them, so no policy
--   ever matches — zero read and zero write, same as migration 13.
--
-- staff_announcements_feed() is a SECURITY DEFINER RPC for the board: it
-- returns the live announcements WITH the author's display name. A plain
-- PostgREST join cannot do that for GURU — the migration-13 staff SELECT
-- policy only lets a guru read her own directory row. Leaders use the
-- table directly (they may read the whole directory). The function returns
-- zero rows for anyone without an active staff role.
--
-- seed_tag is an internal housekeeping marker like migration 13 — never
-- granted to `authenticated`.
--
-- Idempotent: IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS and
-- repeatable GRANT/REVOKE; re-running is a no-op.
--
-- NOT YET APPLIED — apply remotely via Supabase Management API
--   POST /v1/projects/<ref>/database/query
-- (same method as migrations 03-13 — do not `supabase link`).

-- ===========================================================================
-- 1. Table
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.staff_announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_staff_id UUID REFERENCES public.staff(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    pinned BOOLEAN NOT NULL DEFAULT FALSE,
    published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ,
    seed_tag TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    CHECK (char_length(title) BETWEEN 1 AND 200),
    CHECK (char_length(body) BETWEEN 1 AND 10000),
    CHECK (expires_at IS NULL OR expires_at > published_at)
);

-- The board's natural order: pinned first, newest first inside each group.
CREATE INDEX IF NOT EXISTS idx_staff_announcements_board
    ON public.staff_announcements (pinned DESC, published_at DESC);

ALTER TABLE public.staff_announcements ENABLE ROW LEVEL SECURITY;

-- ===========================================================================
-- 2. Policies — read
-- ===========================================================================

-- Leaders manage the board, so they see scheduled and expired items too.
DROP POLICY IF EXISTS "Leaders read all announcements" ON public.staff_announcements;
CREATE POLICY "Leaders read all announcements"
    ON public.staff_announcements
    FOR SELECT
    TO authenticated
    USING (public.current_staff_role() IN ('ADMIN', 'KEPALA_SEKOLAH'));

-- Every active staff member (including leaders — policies OR together)
-- reads announcements inside their live window.
DROP POLICY IF EXISTS "Staff read live announcements" ON public.staff_announcements;
CREATE POLICY "Staff read live announcements"
    ON public.staff_announcements
    FOR SELECT
    TO authenticated
    USING (
        public.current_staff_role() IS NOT NULL
        AND published_at <= NOW()
        AND (expires_at IS NULL OR expires_at > NOW())
    );

-- ===========================================================================
-- 3. Policies — write (leaders only, authorship forced to the caller)
-- ===========================================================================

DROP POLICY IF EXISTS "Leaders create announcements" ON public.staff_announcements;
CREATE POLICY "Leaders create announcements"
    ON public.staff_announcements
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.current_staff_role() IN ('ADMIN', 'KEPALA_SEKOLAH')
        AND author_staff_id = public.current_staff_id()
        AND created_by = auth.uid()
        AND updated_by = auth.uid()
    );

DROP POLICY IF EXISTS "Leaders update announcements" ON public.staff_announcements;
CREATE POLICY "Leaders update announcements"
    ON public.staff_announcements
    FOR UPDATE
    TO authenticated
    USING (public.current_staff_role() IN ('ADMIN', 'KEPALA_SEKOLAH'))
    WITH CHECK (
        public.current_staff_role() IN ('ADMIN', 'KEPALA_SEKOLAH')
        AND updated_by = auth.uid()
    );

DROP POLICY IF EXISTS "Leaders delete announcements" ON public.staff_announcements;
CREATE POLICY "Leaders delete announcements"
    ON public.staff_announcements
    FOR DELETE
    TO authenticated
    USING (public.current_staff_role() IN ('ADMIN', 'KEPALA_SEKOLAH'));

-- ===========================================================================
-- 4. Grants — anon gets nothing; authenticated gets the board columns plus
--    the narrow write sets. Audit columns (created_by/updated_by are forced
--    to auth.uid() by the policies) stay out of SELECT.
-- ===========================================================================

REVOKE ALL ON public.staff_announcements FROM anon;
REVOKE ALL ON public.staff_announcements FROM authenticated;

GRANT SELECT (id, author_staff_id, title, body, pinned, published_at, expires_at)
    ON public.staff_announcements TO authenticated;
GRANT INSERT (author_staff_id, title, body, pinned, published_at, expires_at,
              created_by, updated_by)
    ON public.staff_announcements TO authenticated;
GRANT UPDATE (title, body, pinned, published_at, expires_at, updated_at, updated_by)
    ON public.staff_announcements TO authenticated;
GRANT DELETE ON public.staff_announcements TO authenticated;

-- ===========================================================================
-- 5. staff_announcements_feed() — the board projection every staff role can
--    call: live announcements + author display name. SECURITY DEFINER so the
--    author join is not subject to the caller's narrow staff-row visibility
--    (a guru may only read her own staff row, but should still see who
--     posted). Returns zero rows for non-staff callers.
-- ===========================================================================

CREATE OR REPLACE FUNCTION public.staff_announcements_feed()
RETURNS TABLE (
    id UUID,
    title TEXT,
    body TEXT,
    pinned BOOLEAN,
    published_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    author_name TEXT
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT a.id, a.title, a.body, a.pinned, a.published_at, a.expires_at,
           s.full_name
      FROM public.staff_announcements a
      LEFT JOIN public.staff s ON s.id = a.author_staff_id
     WHERE public.current_staff_role() IS NOT NULL
       AND a.published_at <= NOW()
       AND (a.expires_at IS NULL OR a.expires_at > NOW())
     ORDER BY a.pinned DESC, a.published_at DESC
$$;

REVOKE ALL ON FUNCTION public.staff_announcements_feed() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_announcements_feed() TO authenticated;

-- ===========================================================================
-- 6. seed_tag stays service-role only (no GRANT issued) — same housekeeping
--    contract as migration 13.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Rollback (manual — restores the EXACT pre-17 state):
--
--   DROP FUNCTION IF EXISTS public.staff_announcements_feed();
--   DROP TABLE IF EXISTS public.staff_announcements;
--
--   No policies, grants, or columns on pre-existing tables are touched by
--   this migration, so nothing else needs reverting.
-- ---------------------------------------------------------------------------
