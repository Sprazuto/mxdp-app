-- Migration: 08_daily_activities.sql
-- Description: Admin-authored daily activity posts for the parent portal
--   (admin writes via service role; linked parents read published posts)
--
-- Adds two tables:
--   public.activity_posts         — one row per admin-authored update.
--   public.activity_post_targets  — the school-selected audience: which
--     registrations (children) a post is about. A post is visible to a
--     parent iff it is PUBLISHED and at least one target registration is
--     linked to that parent's auth user via registration_parents
--     (migration 07). There is deliberately no "broadcast to all" audience:
--     the audience is always an explicit per-registration selection.
--
-- Row-level access for parents (authenticated role):
--   - activity_posts: SELECT only for status='PUBLISHED' rows whose targets
--     intersect the caller's own registration_parents links. Parents see the
--     post columns they render (id, created_at, activity_date, title, body,
--     status, published_at) — created_by/updated_at stay service-role only.
--   - activity_post_targets: SELECT limited to target rows pointing at a
--     registration linked to the caller. This is what lets the posts policy's
--     EXISTS subquery resolve the caller's links under RLS — the same pattern
--     migration 07 uses for registrations→registration_parents. A parent can
--     enumerate (post_id, registration_id) pairs for their own children —
--     including post ids still in DRAFT — but can never read the post row
--     itself until it is published. No other child's targets are visible.
--
--   Mutual policy recursion is impossible: the targets policy references
--   only registration_parents, never activity_posts.
--
-- Writes: no INSERT/UPDATE/DELETE grant or policy exists for anon or
-- authenticated on either table. All authoring goes through the service
-- role (admin server actions, which re-verify the admin allowlist), which
-- bypasses RLS entirely. Parents cannot create, edit, publish or delete.
--
-- Idempotent: IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS and
-- repeatable GRANT/REVOKE; re-running is a no-op.
--
-- Prerequisites: migrations 02 (registrations) and 07 (registration_parents)
-- applied. NOT YET APPLIED — apply remotely via Supabase Management API
--   POST /v1/projects/<ref>/database/query
-- (same method as migrations 03-07 — do not `supabase link`).

CREATE TABLE IF NOT EXISTS public.activity_posts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- The school day the post describes; drives the parent-feed ordering.
    activity_date DATE NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED')),
    -- Set the first time the post is saved as PUBLISHED; kept on unpublish
    -- as an audit trail. Parents never see draft rows at all.
    published_at TIMESTAMPTZ,
    -- Audit trail: which admin account authored the post. NULL when the
    -- authoring admin user is later deleted.
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.activity_post_targets (
    post_id UUID NOT NULL REFERENCES public.activity_posts(id) ON DELETE CASCADE,
    registration_id UUID NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
    PRIMARY KEY (post_id, registration_id)
);

CREATE INDEX IF NOT EXISTS idx_activity_posts_status_date
    ON public.activity_posts (status, activity_date DESC);
CREATE INDEX IF NOT EXISTS idx_activity_post_targets_registration
    ON public.activity_post_targets (registration_id);

ALTER TABLE public.activity_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_post_targets ENABLE ROW LEVEL SECURITY;

-- Parents read a post only when it is published AND a school-selected target
-- registration is explicitly linked to their account (migration 07 links).
DROP POLICY IF EXISTS "Parents read published activities for linked registrations" ON public.activity_posts;
CREATE POLICY "Parents read published activities for linked registrations"
    ON public.activity_posts
    FOR SELECT
    TO authenticated
    USING (
        status = 'PUBLISHED'
        AND EXISTS (
            SELECT 1 FROM public.activity_post_targets t
            JOIN public.registration_parents rp
              ON rp.registration_id = t.registration_id
            WHERE t.post_id = activity_posts.id
              AND rp.parent_user_id = auth.uid()
        )
    );

-- Parents read only target rows that point at their own linked
-- registrations — enough for the posts policy's EXISTS subquery to resolve,
-- and nothing about other families' children.
DROP POLICY IF EXISTS "Parents read activity targets for linked registrations" ON public.activity_post_targets;
CREATE POLICY "Parents read activity targets for linked registrations"
    ON public.activity_post_targets
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.registration_parents rp
            WHERE rp.registration_id = activity_post_targets.registration_id
              AND rp.parent_user_id = auth.uid()
        )
    );

-- Grants: nothing for anon; authenticated gets exactly what the portal
-- reads. Column-level SELECT on activity_posts matches migration 07's
-- registrations re-scope: `status` is granted because the RLS expression
-- references it and the parent feed filters/labels on it; created_by and
-- updated_at remain service-role only.
REVOKE ALL ON public.activity_posts FROM anon;
REVOKE ALL ON public.activity_posts FROM authenticated;
GRANT SELECT (id, created_at, activity_date, title, body, status, published_at)
    ON public.activity_posts TO authenticated;

REVOKE ALL ON public.activity_post_targets FROM anon;
REVOKE ALL ON public.activity_post_targets FROM authenticated;
GRANT SELECT ON public.activity_post_targets TO authenticated;

-- The service role is the only writer (admin server actions). Hosted
-- Supabase already grants it table privileges via default privileges; the
-- explicit grant keeps this migration self-contained if defaults drifted.
GRANT ALL ON public.activity_posts TO service_role;
GRANT ALL ON public.activity_post_targets TO service_role;

-- ---------------------------------------------------------------------------
-- Rollback (manual — removes exactly what this migration added):
--
--   DROP POLICY IF EXISTS "Parents read published activities for linked registrations" ON public.activity_posts;
--   DROP POLICY IF EXISTS "Parents read activity targets for linked registrations" ON public.activity_post_targets;
--   DROP TABLE IF EXISTS public.activity_post_targets;
--   DROP TABLE IF EXISTS public.activity_posts;
--
-- Indexes, grants and policies above live and die with the tables; no
-- pre-existing privileges were touched, so nothing else needs restoring.
-- If the live project accumulated grant drift beyond the documented
-- baseline, snapshot first:
--   SELECT grantee, privilege_type, table_name
--     FROM information_schema.role_table_grants
--    WHERE table_schema='public' AND table_name IN
--          ('activity_posts','activity_post_targets');
--   SELECT grantee, privilege_type, column_name
--     FROM information_schema.column_privileges
--    WHERE table_schema='public' AND table_name='activity_posts';
-- ---------------------------------------------------------------------------
