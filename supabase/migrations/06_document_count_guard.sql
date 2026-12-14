-- Migration: 06_document_count_guard.sql
-- Description: Atomic per-registration document-count cap
--
-- Closes a TOCTOU race in POST /api/ppdb/documents: the route's
-- count-then-upload-then-insert sequence lets two concurrent uploads for the
-- same registration both observe < 6 documents and both insert. This trigger
-- makes the cap atomic in Postgres: it locks the parent registrations row
-- (SELECT ... FOR UPDATE) so concurrent writes for the same registration
-- serialize, then counts. A second transaction that was blocked re-reads the
-- count under a fresh READ COMMITTED snapshot once the first commits, sees
-- the row the first inserted, and is rejected.
--
-- UPDATE OF registration_id is included so a reparenting UPDATE cannot slip
-- a document past the cap into a registration that is already full. No app
-- code reparents documents today; the guard covers the path anyway.
--
-- The guard fires on EVERY insertion path — the current route handler, any
-- future writer, and manual service-role writes — and mirrors
-- MAX_DOCUMENTS_PER_REGISTRATION (6) in src/lib/registration-documents.ts.
-- The route keeps its advisory pre-check (it saves an upload round-trip when
-- the cap is already reached); this trigger is the authoritative boundary.
--
-- Rejected inserts raise ERRCODE 23514 (check_violation) with a
-- 'document_count_exceeded' marker so the route can map it back to the same
-- 400 "Maksimal 6 dokumen" response the pre-check already returns.
--
-- Lock scope: only writers touching the SAME registrations row serialize —
-- plain SELECTs never block on FOR UPDATE, so parent status lookups and
-- admin reads are unaffected. Different registrations never contend.
--
-- Idempotent: CREATE OR REPLACE + DROP TRIGGER IF EXISTS; re-running is a
-- no-op. Rollback is a single DROP TRIGGER + DROP FUNCTION (no data touched).
--
-- NOT YET APPLIED — apply remotely via Supabase Management API
--   POST /v1/projects/<ref>/database/query
-- (same method as migrations 03/04/05 — do not `supabase link`).

CREATE OR REPLACE FUNCTION public.enforce_registration_document_limit()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_count INTEGER;
BEGIN
    -- Serialize inserts for the same registration on the parent row lock.
    -- The parent row always exists (FK), so PERFORM always finds it; taking
    -- the lock here also serializes against admin document deletes and
    -- status updates on the same registration.
    PERFORM 1 FROM public.registrations
        WHERE id = NEW.registration_id FOR UPDATE;

    -- Exclude the row being written: on a reparenting UPDATE the old tuple
    -- still sits under its previous registration_id, but if a writer ever
    -- "reparents" a row to the same registration it must not count itself.
    SELECT count(*) INTO v_count
    FROM public.registration_documents
    WHERE registration_id = NEW.registration_id
      AND id <> NEW.id;

    IF v_count >= 6 THEN
        RAISE EXCEPTION 'document_count_exceeded: registration % already has % documents',
            NEW.registration_id, v_count
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

-- Trigger functions are invoked by the trigger mechanism, never called
-- directly — revoke everything anyway so nothing else can exec it.
REVOKE ALL ON FUNCTION public.enforce_registration_document_limit() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.enforce_registration_document_limit() FROM anon, authenticated;

DROP TRIGGER IF EXISTS registration_documents_limit ON public.registration_documents;
CREATE TRIGGER registration_documents_limit
    BEFORE INSERT OR UPDATE OF registration_id ON public.registration_documents
    FOR EACH ROW
    EXECUTE FUNCTION public.enforce_registration_document_limit();
