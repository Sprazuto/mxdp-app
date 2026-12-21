-- Migration: 22_parent_staff_messaging.sql
-- Description: Two-way parent ↔ staff messaging — a parent starts a
--   conversation thread about one of her linked children, addressed to a
--   teacher of that child's rombel or to the school inbox (admin/kepsek);
--   both sides exchange messages inside the thread.
--
-- Tables:
--   public.message_threads — one row per conversation. registration_id is
--     the child the thread concerns; parent_user_id the parent account that
--     owns it; staff_id the addressee — a staff.id of a rombel teacher or an
--     active ADMIN, or NULL meaning the school inbox (kepala sekolah +
--     admin-fallback read it). status OPEN/CLOSED; a CLOSED thread accepts
--     no new messages until someone reopens it.
--   public.messages — one row per message. sender_role 'PARENT'|'STAFF';
--     sender_user_id is always the auth user; sender_staff_id additionally
--     pins the sender's staff row for STAFF senders (NULL only when the
--     admin-fallback account — env allowlist, no staff row — replies via
--     the service role). read_at is stamped once by the receiving side; a
--     NULL read_at is the unread state the portal badges count.
--
-- RLS:
--   message_threads SELECT — three audiences OR together:
--       · the owning parent, only while her registration_parents link to
--         the thread's registration still exists;
--       · leaders (ADMIN, KEPALA_SEKOLAH) — every thread;
--       · GURU — threads about a child in a rombel SHE teaches, addressed
--         to a teacher OF THAT SAME rombel (a thread to the school inbox or
--         to an ADMIN stays invisible to her even for her own students).
--   message_threads INSERT — parents only, for a registration they are
--     linked to, with staff_id forced to NULL, an active ADMIN, or a
--     teacher of that child's rombel. created_by/updated_by forced to
--     auth.uid().
--   message_threads UPDATE — status/updated_* only; any participant who can
--     see the thread may open/close it (updated_by forced to auth.uid()).
--   messages SELECT — caller sees the parent thread (same scoping).
--   messages INSERT — a visible OPEN thread only; PARENT senders carry no
--     sender_staff_id, STAFF senders carry exactly current_staff_id().
--   messages UPDATE — read_at only, and only the receiving side may set it:
--     parents stamp STAFF messages, staff stamp PARENT messages; the
--     WITH CHECK forbids writing NULL so a message can never be "unread".
--   DELETE — no grants, no policies: retention stays with the school
--     (service role / manual cleanup only).
--
-- Parents and anon never match a staff role (current_staff_role() is NULL
-- for them), and anon holds zero grants — same posture as migration 13.
-- Parents also cannot read staff/rombel_teachers rows, so the policies
-- delegate the cross-table checks to SECURITY DEFINER helpers that return
-- booleans only (same technique as current_staff_id()/current_staff_role()):
--   public.message_thread_visible(thread_id)      — may the caller see it?
--   public.message_thread_addressee_ok(staff,reg) — is the addressee legal
--                                                   for this child?
--
-- Feed RPCs (SECURITY DEFINER) resolve display names a caller could never
-- join herself — a parent cannot read staff rows, a guru cannot read other
-- teachers' rows — mirroring staff_announcements_feed() from migration 17:
--   parent_message_recipients()  — addressee options per linked child.
--   parent_message_threads()     — parent's inbox projection + unread count.
--   staff_message_threads()      — staff inbox projection + unread count.
--   message_thread_detail(id)    — header facts for one visible thread.
--   message_thread_messages(id)  — one visible thread's messages + names.
--   message_unread_count()       — the caller's total unread (badge).
--
-- seed_tag is an internal housekeeping marker like migration 13 — never
-- granted to `authenticated`.
--
-- Idempotent: IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS and
-- repeatable GRANT/REVOKE; re-running is a no-op.
--
-- NOT YET APPLIED — apply remotely via Supabase Management API
--   POST /v1/projects/<ref>/database/query
-- (same method as migrations 03-17 — do not `supabase link`).

-- ===========================================================================
-- 1. Tables
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.message_threads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    registration_id UUID NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
    parent_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    staff_id UUID REFERENCES public.staff(id) ON DELETE SET NULL,
    subject TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
    seed_tag TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    CHECK (char_length(subject) BETWEEN 1 AND 200)
);

CREATE INDEX IF NOT EXISTS idx_message_threads_parent
    ON public.message_threads (parent_user_id);
CREATE INDEX IF NOT EXISTS idx_message_threads_staff
    ON public.message_threads (staff_id) WHERE staff_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_message_threads_registration
    ON public.message_threads (registration_id);

ALTER TABLE public.message_threads ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    thread_id UUID NOT NULL REFERENCES public.message_threads(id) ON DELETE CASCADE,
    sender_role TEXT NOT NULL CHECK (sender_role IN ('PARENT', 'STAFF')),
    sender_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    sender_staff_id UUID REFERENCES public.staff(id) ON DELETE SET NULL,
    body TEXT NOT NULL,
    read_at TIMESTAMPTZ,
    seed_tag TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- A PARENT sender never carries a staff row; a STAFF sender may leave it
    -- NULL only for the admin-fallback account writing via the service role.
    CHECK (sender_role = 'STAFF' OR sender_staff_id IS NULL),
    CHECK (char_length(body) BETWEEN 1 AND 5000)
);

CREATE INDEX IF NOT EXISTS idx_messages_thread
    ON public.messages (thread_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_unread
    ON public.messages (thread_id) WHERE read_at IS NULL;

ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

-- ===========================================================================
-- 2. RLS helper functions (SECURITY DEFINER — same contract as
--    current_staff_id()/current_staff_role(): run as the owner, return only
--    a boolean, and cannot recurse into the policies that call them.)
-- ===========================================================================

/* May the CALLER see this thread? The single source of truth for the read
   scoping — the thread/message policies call it and the feed RPCs reuse it.
     parent  → owns the thread AND is still linked to its registration;
     leaders → every thread;
     guru    → the thread's child sits in a rombel she teaches AND the
               addressee is a teacher of that same rombel (school-inbox and
               ADMIN-addressed threads stay leader-only). */
CREATE OR REPLACE FUNCTION public.message_thread_visible(p_thread_id UUID)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
          FROM public.message_threads t
         WHERE t.id = p_thread_id
           AND (
               (
                   t.parent_user_id = auth.uid()
                   AND EXISTS (
                       SELECT 1 FROM public.registration_parents rp
                        WHERE rp.registration_id = t.registration_id
                          AND rp.parent_user_id = auth.uid()
                   )
               )
               OR public.current_staff_role() IN ('ADMIN', 'KEPALA_SEKOLAH')
               OR (
                   public.current_staff_role() = 'GURU'
                   AND t.staff_id IS NOT NULL
                   AND EXISTS (
                       SELECT 1
                         FROM public.registrations r
                         JOIN public.rombel_teachers rt_me
                           ON rt_me.rombel_id = r.rombel_id
                          AND rt_me.staff_id = public.current_staff_id()
                         JOIN public.rombel_teachers rt_addr
                           ON rt_addr.rombel_id = r.rombel_id
                          AND rt_addr.staff_id = t.staff_id
                        WHERE r.id = t.registration_id
                   )
               )
           )
    )
$$;

/* Is p_staff_id a legal addressee for a thread about p_registration_id?
   Legal targets: the school inbox (NULL), an active ADMIN row, or a staff
   member assigned to that registration's rombel. SECURITY DEFINER because
   parents hold no SELECT on staff/rombel_teachers — the check must run as
   the owner or a parent's INSERT could never validate a teacher target. */
CREATE OR REPLACE FUNCTION public.message_thread_addressee_ok(
    p_staff_id UUID,
    p_registration_id UUID
)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT CASE
        WHEN p_staff_id IS NULL THEN TRUE
        WHEN EXISTS (
            SELECT 1 FROM public.staff s
             WHERE s.id = p_staff_id AND s.is_active AND s.role = 'ADMIN'
        ) THEN TRUE
        ELSE EXISTS (
            SELECT 1
              FROM public.registrations r
              JOIN public.rombel_teachers rt
                ON rt.rombel_id = r.rombel_id
               AND rt.staff_id = p_staff_id
             WHERE r.id = p_registration_id
        )
    END
$$;

REVOKE ALL ON FUNCTION public.message_thread_visible(UUID) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.message_thread_addressee_ok(UUID, UUID) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.message_thread_visible(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.message_thread_addressee_ok(UUID, UUID) TO authenticated;

-- ===========================================================================
-- 3. message_threads — policies
-- ===========================================================================

DROP POLICY IF EXISTS "Participants read own threads" ON public.message_threads;
CREATE POLICY "Participants read own threads"
    ON public.message_threads
    FOR SELECT
    TO authenticated
    USING (public.message_thread_visible(id));

/* Only parents open threads — always for a registration the school linked
   to their account (never a self-picked child), always OPEN (status is not
   INSERT-granted, the default applies), audit columns forced to the
   caller, addressee limited to inbox/ADMIN/child's-rombel teachers. */
DROP POLICY IF EXISTS "Parents start threads for own children" ON public.message_threads;
CREATE POLICY "Parents start threads for own children"
    ON public.message_threads
    FOR INSERT
    TO authenticated
    WITH CHECK (
        parent_user_id = auth.uid()
        AND created_by = auth.uid()
        AND updated_by = auth.uid()
        AND status = 'OPEN'
        AND EXISTS (
            SELECT 1 FROM public.registration_parents rp
             WHERE rp.registration_id = message_threads.registration_id
               AND rp.parent_user_id = auth.uid()
        )
        AND public.message_thread_addressee_ok(staff_id, registration_id)
    );

/* Participants open/close the threads they can see. Only status and the
   audit columns are UPDATE-granted — subject, registration and addressee
   can never move. */
DROP POLICY IF EXISTS "Participants update own threads" ON public.message_threads;
CREATE POLICY "Participants update own threads"
    ON public.message_threads
    FOR UPDATE
    TO authenticated
    USING (public.message_thread_visible(id))
    WITH CHECK (
        public.message_thread_visible(id)
        AND updated_by = auth.uid()
    );

-- ===========================================================================
-- 4. messages — policies
-- ===========================================================================

DROP POLICY IF EXISTS "Thread participants read messages" ON public.messages;
CREATE POLICY "Thread participants read messages"
    ON public.messages
    FOR SELECT
    TO authenticated
    USING (public.message_thread_visible(thread_id));

DROP POLICY IF EXISTS "Parents reply in own open threads" ON public.messages;
CREATE POLICY "Parents reply in own open threads"
    ON public.messages
    FOR INSERT
    TO authenticated
    WITH CHECK (
        sender_role = 'PARENT'
        AND sender_user_id = auth.uid()
        AND sender_staff_id IS NULL
        AND EXISTS (
            SELECT 1 FROM public.message_threads t
             WHERE t.id = messages.thread_id
               AND t.status = 'OPEN'
        )
        AND public.message_thread_visible(thread_id)
    );

DROP POLICY IF EXISTS "Staff reply in accessible open threads" ON public.messages;
CREATE POLICY "Staff reply in accessible open threads"
    ON public.messages
    FOR INSERT
    TO authenticated
    WITH CHECK (
        sender_role = 'STAFF'
        AND sender_user_id = auth.uid()
        AND sender_staff_id = public.current_staff_id()
        AND EXISTS (
            SELECT 1 FROM public.message_threads t
             WHERE t.id = messages.thread_id
               AND t.status = 'OPEN'
        )
        AND public.message_thread_visible(thread_id)
    );

/* Read receipts — the receiving side stamps read_at, never clears it, and
   never touches the other party's messages (or threads it cannot see). The
   caller-side identity is explicit: only the thread's own parent may stamp
   STAFF messages (a staff viewer cannot fake a parent's read receipt), and
   only an actual staff member may stamp PARENT messages (a parent cannot
   fake the school having read her own message). The read_at IS NOT NULL
   guard lives in WITH CHECK so a crafted PATCH setting read_at back to
   NULL is rejected outright. */
DROP POLICY IF EXISTS "Parents mark staff messages read" ON public.messages;
CREATE POLICY "Parents mark staff messages read"
    ON public.messages
    FOR UPDATE
    TO authenticated
    USING (
        sender_role = 'STAFF'
        AND thread_id IN (
            SELECT t.id FROM public.message_threads t
             WHERE t.parent_user_id = auth.uid()
        )
    )
    WITH CHECK (
        sender_role = 'STAFF'
        AND read_at IS NOT NULL
        AND thread_id IN (
            SELECT t.id FROM public.message_threads t
             WHERE t.parent_user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "Staff mark parent messages read" ON public.messages;
CREATE POLICY "Staff mark parent messages read"
    ON public.messages
    FOR UPDATE
    TO authenticated
    USING (
        sender_role = 'PARENT'
        AND public.current_staff_role() IS NOT NULL
        AND public.message_thread_visible(thread_id)
    )
    WITH CHECK (
        sender_role = 'PARENT'
        AND read_at IS NOT NULL
        AND public.current_staff_role() IS NOT NULL
        AND public.message_thread_visible(thread_id)
    );

-- ===========================================================================
-- 5. Grants — anon gets nothing; authenticated gets the read/write surface
--    above. Audit columns (created_by/updated_by are forced to auth.uid() by
--    the policies) stay out of SELECT; seed_tag stays service-role only.
-- ===========================================================================

REVOKE ALL ON public.message_threads FROM anon;
REVOKE ALL ON public.message_threads FROM authenticated;
GRANT SELECT (id, registration_id, parent_user_id, staff_id, subject, status,
              created_at, updated_at)
    ON public.message_threads TO authenticated;
GRANT INSERT (registration_id, parent_user_id, staff_id, subject,
              created_by, updated_by)
    ON public.message_threads TO authenticated;
GRANT UPDATE (status, updated_at, updated_by)
    ON public.message_threads TO authenticated;

REVOKE ALL ON public.messages FROM anon;
REVOKE ALL ON public.messages FROM authenticated;
GRANT SELECT (id, thread_id, sender_role, sender_user_id, sender_staff_id,
              body, read_at, created_at)
    ON public.messages TO authenticated;
GRANT INSERT (thread_id, sender_role, sender_user_id, sender_staff_id, body)
    ON public.messages TO authenticated;
GRANT UPDATE (read_at)
    ON public.messages TO authenticated;

-- ===========================================================================
-- 6. Feed RPCs (SECURITY DEFINER — see header: they exist to join display
--    names and counters the caller's own table privileges cannot reach.
--    Every one re-checks the caller's identity internally; PostgREST shows
--    zero rows to anyone without a matching audience.)
-- ===========================================================================

/* Whom may this parent write to, per linked child: every ACTIVE teacher of
   the child's rombel (homeroom first) plus the school inbox row
   (staff_id NULL → 'Admin / Sekolah'). Drives the compose form; mirrors the
   message_thread_addressee_ok() rule exactly. */
CREATE OR REPLACE FUNCTION public.parent_message_recipients()
RETURNS TABLE (
    registration_id UUID,
    child_name TEXT,
    staff_id UUID,
    label TEXT,
    is_homeroom BOOLEAN
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT r.id, r.child_full_name, s.id,
           s.full_name || CASE WHEN rb.name IS NOT NULL
                               THEN ' · ' || rb.name ELSE '' END,
           rt.is_homeroom
      FROM public.registration_parents rp
      JOIN public.registrations r ON r.id = rp.registration_id
      JOIN public.rombel_teachers rt ON rt.rombel_id = r.rombel_id
      JOIN public.staff s ON s.id = rt.staff_id AND s.is_active
      LEFT JOIN public.rombel rb ON rb.id = r.rombel_id
     WHERE rp.parent_user_id = auth.uid()
    UNION ALL
    SELECT r.id, r.child_full_name, NULL, 'Admin / Sekolah', FALSE
      FROM public.registration_parents rp
      JOIN public.registrations r ON r.id = rp.registration_id
     WHERE rp.parent_user_id = auth.uid()
     ORDER BY 1, 5 DESC, 4
$$;

/* The parent portal inbox: her threads with the addressee's display name,
   the child's name, a last-message preview and the unread-from-staff count.
   Linked-registration enforcement matches the thread SELECT policy. */
CREATE OR REPLACE FUNCTION public.parent_message_threads()
RETURNS TABLE (
    id UUID,
    subject TEXT,
    status TEXT,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    registration_id UUID,
    child_name TEXT,
    counterpart_name TEXT,
    last_message_at TIMESTAMPTZ,
    last_message_body TEXT,
    unread_count BIGINT
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT t.id, t.subject, t.status, t.created_at, t.updated_at,
           t.registration_id, r.child_full_name,
           COALESCE(s.full_name, 'Admin / Sekolah'),
           lm.created_at, lm.body,
           (SELECT count(*) FROM public.messages mu
             WHERE mu.thread_id = t.id
               AND mu.sender_role = 'STAFF'
               AND mu.read_at IS NULL)
      FROM public.message_threads t
      JOIN public.registrations r ON r.id = t.registration_id
      LEFT JOIN public.staff s ON s.id = t.staff_id
      LEFT JOIN LATERAL (
          SELECT m.created_at, m.body
            FROM public.messages m
           WHERE m.thread_id = t.id
           ORDER BY m.created_at DESC
           LIMIT 1
      ) lm ON TRUE
     WHERE t.parent_user_id = auth.uid()
       AND EXISTS (
           SELECT 1 FROM public.registration_parents rp
            WHERE rp.registration_id = t.registration_id
              AND rp.parent_user_id = auth.uid()
       )
     ORDER BY lm.created_at DESC NULLS LAST, t.created_at DESC
$$;

/* The staff inbox: threads visible under the caller's role (leaders see
   all; a guru sees her rombels' teacher-addressed threads) with the
   parent's name from the registration, child + rombel labels, the
   addressee's name, and the unread-from-parent count. Returns zero rows
   for non-staff callers. */
CREATE OR REPLACE FUNCTION public.staff_message_threads()
RETURNS TABLE (
    id UUID,
    subject TEXT,
    status TEXT,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    registration_id UUID,
    parent_name TEXT,
    child_name TEXT,
    rombel_name TEXT,
    addressee_name TEXT,
    last_message_at TIMESTAMPTZ,
    last_message_body TEXT,
    unread_count BIGINT
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT t.id, t.subject, t.status, t.created_at, t.updated_at,
           t.registration_id, r.parent_name, r.child_full_name, rb.name,
           COALESCE(s.full_name, 'Admin / Sekolah'),
           lm.created_at, lm.body,
           (SELECT count(*) FROM public.messages mu
             WHERE mu.thread_id = t.id
               AND mu.sender_role = 'PARENT'
               AND mu.read_at IS NULL)
      FROM public.message_threads t
      JOIN public.registrations r ON r.id = t.registration_id
      LEFT JOIN public.rombel rb ON rb.id = r.rombel_id
      LEFT JOIN public.staff s ON s.id = t.staff_id
      LEFT JOIN LATERAL (
          SELECT m.created_at, m.body
            FROM public.messages m
           WHERE m.thread_id = t.id
           ORDER BY m.created_at DESC
           LIMIT 1
      ) lm ON TRUE
     WHERE public.message_thread_visible(t.id)
       AND public.current_staff_role() IS NOT NULL
     ORDER BY lm.created_at DESC NULLS LAST, t.created_at DESC
$$;

/* Header facts for one thread the caller may see — both portals render
   their conversation header from this. Zero rows otherwise. */
CREATE OR REPLACE FUNCTION public.message_thread_detail(p_thread_id UUID)
RETURNS TABLE (
    id UUID,
    subject TEXT,
    status TEXT,
    created_at TIMESTAMPTZ,
    registration_id UUID,
    child_name TEXT,
    parent_name TEXT,
    rombel_name TEXT,
    staff_id UUID,
    staff_name TEXT
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT t.id, t.subject, t.status, t.created_at, t.registration_id,
           r.child_full_name, r.parent_name, rb.name,
           t.staff_id, s.full_name
      FROM public.message_threads t
      JOIN public.registrations r ON r.id = t.registration_id
      LEFT JOIN public.rombel rb ON rb.id = r.rombel_id
      LEFT JOIN public.staff s ON s.id = t.staff_id
     WHERE t.id = p_thread_id
       AND public.message_thread_visible(t.id)
     LIMIT 1
$$;

/* One thread's message list with resolved sender names: PARENT senders
   take the registration's parent_name; STAFF senders take the staff row's
   full_name ('Admin' when the admin-fallback account wrote, i.e. no staff
   row). Zero rows for callers without thread access. */
CREATE OR REPLACE FUNCTION public.message_thread_messages(p_thread_id UUID)
RETURNS TABLE (
    id UUID,
    sender_role TEXT,
    sender_name TEXT,
    body TEXT,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT m.id, m.sender_role,
           CASE
               WHEN m.sender_role = 'PARENT' THEN r.parent_name
               ELSE COALESCE(s.full_name, 'Admin')
           END,
           m.body, m.read_at, m.created_at
      FROM public.messages m
      JOIN public.message_threads t ON t.id = m.thread_id
      JOIN public.registrations r ON r.id = t.registration_id
      LEFT JOIN public.staff s ON s.id = m.sender_staff_id
     WHERE m.thread_id = p_thread_id
       AND public.message_thread_visible(p_thread_id)
     ORDER BY m.created_at ASC, m.id ASC
$$;

/* Total unread for the nav badges — the OTHER party's messages the caller
   has not stamped yet. Parents count STAFF messages in their own threads;
   staff count PARENT messages in threads they may see; everyone else 0. */
CREATE OR REPLACE FUNCTION public.message_unread_count()
RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT CASE
        WHEN public.current_staff_role() IS NOT NULL THEN (
            SELECT count(*)::int
              FROM public.messages m
             WHERE m.sender_role = 'PARENT'
               AND m.read_at IS NULL
               AND public.message_thread_visible(m.thread_id)
        )
        ELSE (
            SELECT count(*)::int
              FROM public.messages m
              JOIN public.message_threads t ON t.id = m.thread_id
             WHERE m.sender_role = 'STAFF'
               AND m.read_at IS NULL
               AND t.parent_user_id = auth.uid()
               AND EXISTS (
                   SELECT 1 FROM public.registration_parents rp
                    WHERE rp.registration_id = t.registration_id
                      AND rp.parent_user_id = auth.uid()
               )
        )
    END
$$;

REVOKE ALL ON FUNCTION public.parent_message_recipients() FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.parent_message_threads() FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.staff_message_threads() FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.message_thread_detail(UUID) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.message_thread_messages(UUID) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.message_unread_count() FROM public, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.parent_message_recipients() TO authenticated;
GRANT EXECUTE ON FUNCTION public.parent_message_threads() TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_message_threads() TO authenticated;
GRANT EXECUTE ON FUNCTION public.message_thread_detail(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.message_thread_messages(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.message_unread_count() TO authenticated;

-- ===========================================================================
-- 7. seed_tag stays service-role only on both tables (no GRANT issued) —
--    same housekeeping contract as migration 13.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Rollback (manual — restores the EXACT pre-22 state):
--
--   DROP FUNCTION IF EXISTS public.parent_message_recipients();
--   DROP FUNCTION IF EXISTS public.parent_message_threads();
--   DROP FUNCTION IF EXISTS public.staff_message_threads();
--   DROP FUNCTION IF EXISTS public.message_thread_detail(UUID);
--   DROP FUNCTION IF EXISTS public.message_thread_messages(UUID);
--   DROP FUNCTION IF EXISTS public.message_unread_count();
--   DROP FUNCTION IF EXISTS public.message_thread_visible(UUID);
--   DROP FUNCTION IF EXISTS public.message_thread_addressee_ok(UUID, UUID);
--   DROP TABLE IF EXISTS public.messages;
--   DROP TABLE IF EXISTS public.message_threads;
--
--   No policies, grants, or columns on pre-existing tables are touched by
--   this migration, so nothing else needs reverting.
-- ---------------------------------------------------------------------------
