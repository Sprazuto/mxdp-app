-- Migration: 21_gallery.sql
-- Description: Galeri / dokumentasi kegiatan — photo albums for the public
--   site (/galeri), the parent portal (/dasbor/galeri) and the staff portal
--   (/staf/galeri). Staf (ADMIN, KEPALA_SEKOLAH, GURU) manage albums and
--   photos; anonymous visitors read only `public` albums; every signed-in
--   account (orang tua) reads all albums.
--
-- Tables:
--   public.gallery_albums — one row per kegiatan/album: judul, tanggal
--     kegiatan, deskripsi, visibility ('public' | 'orang_tua') and an
--     optional cover pointer into gallery_photos.
--   public.gallery_photos — one row per foto: album_id, storage bucket +
--     object path, caption and urutan (sort_order). `bucket` mirrors the
--     album's visibility at upload time; a visibility flip moves the
--     objects between buckets and rewrites this column (service role).
--
-- Storage (bytes never ride PostgREST — service-role only, like
--   migration 05's ppdb-documents):
--   gallery-public  — public bucket; objects are served on the permanent
--     /storage/v1/object/public/ URL for anon visitors and search crawlers.
--   gallery-parents — private bucket; no storage.objects policies, so only
--     service_role traffic touches it. Parents and staf get short-lived
--     signed URLs minted server-side after requireParent()/requireStaff().
--
-- RLS:
--   gallery_albums SELECT  — anon: visibility='public' rows only;
--             authenticated: all rows (orang tua login membaca semua).
--   gallery_photos SELECT  — anon: photos whose album is public;
--             authenticated: all rows.
--   INSERT/UPDATE/DELETE (both) — authenticated callers where
--             public.current_staff_role() IS NOT NULL (semua peran staf:
--             ADMIN, KEPALA_SEKOLAH, GURU). created_by/updated_by are forced
--             to auth.uid() by WITH CHECK, as in migration 17. Accounts
--             without a staff row (admin-fallback, parents) can never
--             write — their traffic goes through the service role which
--             bypasses RLS.
--
-- Object path convention: <album_id>/<photo_id>.<ext>
--
-- seed_tag is an internal housekeeping marker like migrations 13/17 —
-- never granted to `authenticated`.
--
-- Idempotent: IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS and
-- repeatable GRANT/REVOKE; re-running is a no-op.
--
-- Applied remotely via Supabase Management API
--   POST /v1/projects/xfuhblvopseswfownnmf/database/query
-- on 2026-12-21 (same method as migrations 03-17 — do not `supabase link`).

-- ===========================================================================
-- 1. Tables
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.gallery_albums (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    event_date DATE NOT NULL,
    description TEXT,
    visibility TEXT NOT NULL DEFAULT 'orang_tua'
        CHECK (visibility IN ('public', 'orang_tua')),
    cover_photo_id UUID, -- FK added after gallery_photos exists (circular)
    seed_tag TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    CHECK (char_length(title) BETWEEN 1 AND 200),
    CHECK (description IS NULL OR char_length(description) <= 4000)
);

CREATE TABLE IF NOT EXISTS public.gallery_photos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    album_id UUID NOT NULL REFERENCES public.gallery_albums(id) ON DELETE CASCADE,
    bucket TEXT NOT NULL
        CHECK (bucket IN ('gallery-public', 'gallery-parents')),
    storage_path TEXT NOT NULL,
    caption TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    width INTEGER CHECK (width IS NULL OR (width > 0 AND width <= 10000)),
    height INTEGER CHECK (height IS NULL OR (height > 0 AND height <= 10000)),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    CHECK (caption IS NULL OR char_length(caption) <= 300),
    UNIQUE (bucket, storage_path)
);

-- Circular FK (albums→photos, photos→albums): DROP+ADD keeps re-runs a
-- no-op since Postgres has no ADD CONSTRAINT IF NOT EXISTS.
ALTER TABLE public.gallery_albums
    DROP CONSTRAINT IF EXISTS gallery_albums_cover_photo_id_fkey;
ALTER TABLE public.gallery_albums
    ADD CONSTRAINT gallery_albums_cover_photo_id_fkey
    FOREIGN KEY (cover_photo_id)
    REFERENCES public.gallery_photos(id) ON DELETE SET NULL;

-- Album listing order: newest kegiatan first; photos render in urutan.
CREATE INDEX IF NOT EXISTS idx_gallery_albums_visibility_date
    ON public.gallery_albums (visibility, event_date DESC);
CREATE INDEX IF NOT EXISTS idx_gallery_photos_album_order
    ON public.gallery_photos (album_id, sort_order, created_at);

ALTER TABLE public.gallery_albums ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gallery_photos ENABLE ROW LEVEL SECURITY;

-- ===========================================================================
-- 2. Policies — read
-- ===========================================================================

DROP POLICY IF EXISTS "Anon read public albums" ON public.gallery_albums;
CREATE POLICY "Anon read public albums"
    ON public.gallery_albums
    FOR SELECT
    TO anon
    USING (visibility = 'public');

-- Orang tua (any signed-in account) and staf read every album.
DROP POLICY IF EXISTS "Authenticated read all albums" ON public.gallery_albums;
CREATE POLICY "Authenticated read all albums"
    ON public.gallery_albums
    FOR SELECT
    TO authenticated
    USING (TRUE);

DROP POLICY IF EXISTS "Anon read public album photos" ON public.gallery_photos;
CREATE POLICY "Anon read public album photos"
    ON public.gallery_photos
    FOR SELECT
    TO anon
    USING (
        EXISTS (
            SELECT 1
            FROM public.gallery_albums a
            WHERE a.id = album_id AND a.visibility = 'public'
        )
    );

DROP POLICY IF EXISTS "Authenticated read all photos" ON public.gallery_photos;
CREATE POLICY "Authenticated read all photos"
    ON public.gallery_photos
    FOR SELECT
    TO authenticated
    USING (TRUE);

-- ===========================================================================
-- 3. Policies — write (staf only, audit columns forced to the caller)
-- ===========================================================================

DROP POLICY IF EXISTS "Staff create albums" ON public.gallery_albums;
CREATE POLICY "Staff create albums"
    ON public.gallery_albums
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.current_staff_role() IS NOT NULL
        AND created_by = auth.uid()
        AND updated_by = auth.uid()
    );

DROP POLICY IF EXISTS "Staff update albums" ON public.gallery_albums;
CREATE POLICY "Staff update albums"
    ON public.gallery_albums
    FOR UPDATE
    TO authenticated
    USING (public.current_staff_role() IS NOT NULL)
    WITH CHECK (
        public.current_staff_role() IS NOT NULL
        AND updated_by = auth.uid()
    );

DROP POLICY IF EXISTS "Staff delete albums" ON public.gallery_albums;
CREATE POLICY "Staff delete albums"
    ON public.gallery_albums
    FOR DELETE
    TO authenticated
    USING (public.current_staff_role() IS NOT NULL);

DROP POLICY IF EXISTS "Staff create photos" ON public.gallery_photos;
CREATE POLICY "Staff create photos"
    ON public.gallery_photos
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.current_staff_role() IS NOT NULL
        AND created_by = auth.uid()
    );

DROP POLICY IF EXISTS "Staff update photos" ON public.gallery_photos;
CREATE POLICY "Staff update photos"
    ON public.gallery_photos
    FOR UPDATE
    TO authenticated
    USING (public.current_staff_role() IS NOT NULL)
    WITH CHECK (public.current_staff_role() IS NOT NULL);

DROP POLICY IF EXISTS "Staff delete photos" ON public.gallery_photos;
CREATE POLICY "Staff delete photos"
    ON public.gallery_photos
    FOR DELETE
    TO authenticated
    USING (public.current_staff_role() IS NOT NULL);

-- ===========================================================================
-- 4. Grants — anon reads the same non-audit column set; authenticated gets
--    the narrow write sets. Audit columns and seed_tag stay service-role
--    only (created_by/updated_by are forced to auth.uid() by the policies).
-- ===========================================================================

REVOKE ALL ON public.gallery_albums FROM anon;
REVOKE ALL ON public.gallery_albums FROM authenticated;
REVOKE ALL ON public.gallery_photos FROM anon;
REVOKE ALL ON public.gallery_photos FROM authenticated;

GRANT SELECT (id, title, event_date, description, visibility,
              cover_photo_id, created_at)
    ON public.gallery_albums TO anon;
GRANT SELECT (id, album_id, bucket, storage_path, caption, sort_order,
              width, height, created_at)
    ON public.gallery_photos TO anon;

GRANT SELECT (id, title, event_date, description, visibility,
              cover_photo_id, created_at)
    ON public.gallery_albums TO authenticated;
GRANT INSERT (title, event_date, description, visibility, cover_photo_id,
              created_by, updated_by)
    ON public.gallery_albums TO authenticated;
GRANT UPDATE (title, event_date, description, visibility, cover_photo_id,
              updated_at, updated_by)
    ON public.gallery_albums TO authenticated;
GRANT DELETE ON public.gallery_albums TO authenticated;

GRANT SELECT (id, album_id, bucket, storage_path, caption, sort_order,
              width, height, created_at)
    ON public.gallery_photos TO authenticated;
GRANT INSERT (album_id, bucket, storage_path, caption, sort_order,
              width, height, created_by)
    ON public.gallery_photos TO authenticated;
GRANT UPDATE (caption, sort_order)
    ON public.gallery_photos TO authenticated;
GRANT DELETE ON public.gallery_photos TO authenticated;

-- ===========================================================================
-- 5. Storage buckets — identical file guards to ppdb-documents, split by
--    audience. No storage.objects policies on either: uploads and private
--    downloads are service-role traffic; the public bucket's permanent
--    object URLs need no policy.
-- ===========================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'gallery-public',
    'gallery-public',
    TRUE,
    2097152,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'gallery-parents',
    'gallery-parents',
    FALSE,
    2097152,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- ===========================================================================
-- 6. seed_tag stays service-role only (no GRANT issued) — same housekeeping
--    contract as migrations 13/17.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Rollback (manual — restores the EXACT pre-21 state):
--
--   DROP TABLE IF EXISTS public.gallery_photos;
--   DROP TABLE IF EXISTS public.gallery_albums;
--   DELETE FROM storage.buckets WHERE id IN ('gallery-public', 'gallery-parents');
--   -- plus deleting any objects still inside those buckets first via the
--   -- service role (storage.objects rows cascade with the bucket).
--
--   No policies, grants, or columns on pre-existing tables are touched by
--   this migration, so nothing else needs reverting.
-- ---------------------------------------------------------------------------
