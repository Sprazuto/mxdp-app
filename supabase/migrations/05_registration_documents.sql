-- Migration: 05_registration_documents.sql
-- Description: Private document uploads for PPDB registrations
--   (parent self-service status page + admin review)
--
-- Adds public.registration_documents — metadata rows for files kept in the
-- private Storage bucket `ppdb-documents`. Both are service_role-only: the
-- table enables RLS with NO policies and no anon/authenticated grants, and
-- the bucket is non-public with no storage.objects policies for those roles.
-- The app touches them exclusively through the service-role client in the
-- /api/ppdb/* route handlers, which enforce their own checks (credential
-- re-verification, magic-byte MIME detection, size and count limits).
--
-- Object path convention: <registration_id>/<document_id>.<ext>
--
-- Applied remotely via Supabase Management API
--   POST /v1/projects/xfuhblvopseswfownnmf/database/query
-- on 2026-12-13 (same method as migrations 03/04 — direct Postgres
-- unreachable from the working machine; the CLI keychain session was used).

CREATE TABLE IF NOT EXISTS public.registration_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    registration_id UUID NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('akta_kelahiran', 'kartu_keluarga', 'foto_anak', 'lainnya')),
    storage_path TEXT NOT NULL UNIQUE,
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
    size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 4194304),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_registration_documents_registration_id
    ON public.registration_documents (registration_id);

-- service_role only: RLS enabled, deliberately NO policies, and no table
-- grants for the public roles. service_role bypasses RLS entirely.
ALTER TABLE public.registration_documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.registration_documents FROM anon, authenticated;

-- Private bucket: public = FALSE means objects are never reachable via the
-- public object URL; allowed_mime_types + file_size_limit mirror the column
-- checks above. No storage.objects policies are created — only service_role
-- traffic (which bypasses storage RLS) may read or write.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'ppdb-documents',
    'ppdb-documents',
    FALSE,
    4194304,
    ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;
