-- Migration: 18_payment_submissions.sql
-- Description: Offline-payment confirmation flow — a parent files
--   "sudah bayar" (payment confirmation) with an optional note and a proof
--   photo on a still-payable invoice; a leader (ADMIN or KEPALA_SEKOLAH)
--   verifies it: approve (the app then records the payment through the
--   existing recordPayment path — this table only carries the request) or
--   reject with a note the parent can read.
--
-- There is STILL no payment gateway: money moves offline (cash/transfer)
-- exactly as before. This table is a review queue, not a ledger —
-- public.invoice_payments remains the only record of received money.
--
-- Table:
--   public.payment_submissions — one row per confirmation: invoice_id,
--   parent_user_id (auth.users), optional parent note, bukti_url (object
--   path inside the private Storage bucket `payment-proofs` — never a
--   public URL), status PENDING→APPROVED|REJECTED with verified_by
--   (staff.id) + verified_at + staff_note. The bidirectional CHECK keeps
--   the verification triple all-null while PENDING and all-set once
--   decided — no half-verified row can exist.
--
--   A partial UNIQUE index enforces at most ONE PENDING submission per
--   invoice — a second "sudah bayar" click races safely; a rejected (or
--   approved) submission does not block a fresh confirmation.
--
-- RLS (mirroring the migration-13/14 model):
--   - Parents INSERT/SELECT only their OWN rows, and only while the target
--     invoice is SENT and linked to their account via
--     registration_parents — no submissions on DRAFT/PAID/VOID invoices or
--     other families' invoices.
--   - Leaders (current_staff_role() IN ADMIN/KEPALA_SEKOLAH) read every
--     row. They get NO direct UPDATE policy on purpose: the only write
--     path to the decided state is the SECURITY DEFINER
--     verify_payment_submission() RPC — a raw PostgREST PATCH can never
--     forge a verification (or self-assign verified_by).
--   - Guru/parents/anon: no decision path. Anon holds no grants at all.
--
-- Column grants keep verified_by (staff directory UUID), seed_tag and the
-- INSERT-time server defaults tight: INSERT covers only the parent
-- fields (invoice_id, parent_user_id, note, bukti_url) — status/verified_*
-- always start PENDING/NULL; SELECT exposes what the requester and the
-- queue need including verified_by (same exposure as
-- leave_requests.decided_by). No UPDATE/DELETE grants for public roles.
--
-- verify_payment_submission(p_submission_id, p_status, p_notes):
--   SECURITY DEFINER, authenticated-only EXECUTE. Rejects non-leaders
--   (insufficient_privilege), non-pending submissions (no_data_found),
--   statuses outside APPROVED/REJECTED, and REJECTED without a note (the
--   parent must be told why). verified_by is forced to the caller's staff
--   row — never caller-supplied. Recording the payment stays in the app
--   layer (recordPayment, migration 08/11), so this RPC intentionally
--   does NOT touch invoice_payments.
--
-- Storage: private bucket `payment-proofs` (public = FALSE, image-only,
--   4 MiB cap) with NO storage.objects policies — every read/write goes
--   through the service role (parent upload inside the server action,
--   short-lived signed URLs for the verifier queue), same model as
--   ppdb-documents (migration 05).
--   Object path convention: <invoice_id>/<submission_id>.<ext>
--
-- Idempotent: IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS /
--   repeatable GRANT/REVOKE; re-running is a no-op.
--
-- NOT YET APPLIED — apply remotely via Supabase Management API
--   POST /v1/projects/<ref>/database/query
-- (same method as migrations 03-17 — do not `supabase link`).

-- ===========================================================================
-- 1. Table
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.payment_submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
    parent_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    note TEXT CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 500),
    bukti_url TEXT NOT NULL CHECK (char_length(bukti_url) BETWEEN 1 AND 500),
    status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    verified_by UUID REFERENCES public.staff(id) ON DELETE SET NULL,
    verified_at TIMESTAMPTZ,
    staff_note TEXT
        CHECK (staff_note IS NULL OR char_length(staff_note) BETWEEN 1 AND 1000),
    seed_tag TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (
        (status = 'PENDING' AND verified_by IS NULL AND verified_at IS NULL)
        OR (status <> 'PENDING' AND verified_by IS NOT NULL AND verified_at IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_payment_submissions_invoice
    ON public.payment_submissions (invoice_id);
CREATE INDEX IF NOT EXISTS idx_payment_submissions_parent
    ON public.payment_submissions (parent_user_id);
CREATE INDEX IF NOT EXISTS idx_payment_submissions_status
    ON public.payment_submissions (status, created_at);
-- At most one open confirmation per invoice — race-safe at the index level.
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_submissions_one_pending
    ON public.payment_submissions (invoice_id) WHERE status = 'PENDING';

ALTER TABLE public.payment_submissions ENABLE ROW LEVEL SECURITY;

-- ===========================================================================
-- 2. RLS — parent files/reads own; leaders read all, verify via RPC only.
-- ===========================================================================

DROP POLICY IF EXISTS "Parents read own submissions; leaders read all"
    ON public.payment_submissions;
CREATE POLICY "Parents read own submissions; leaders read all"
    ON public.payment_submissions
    FOR SELECT
    TO authenticated
    USING (
        parent_user_id = auth.uid()
        OR public.current_staff_role() IN ('ADMIN', 'KEPALA_SEKOLAH')
    );

DROP POLICY IF EXISTS "Parents submit proof for own payable invoice"
    ON public.payment_submissions;
CREATE POLICY "Parents submit proof for own payable invoice"
    ON public.payment_submissions
    FOR INSERT
    TO authenticated
    WITH CHECK (
        parent_user_id = auth.uid()
        AND status = 'PENDING'
        AND verified_by IS NULL
        AND verified_at IS NULL
        AND EXISTS (
            SELECT 1
              FROM public.invoices i
              JOIN public.registration_parents rp
                ON rp.registration_id = i.registration_id
             WHERE i.id = payment_submissions.invoice_id
               AND i.status = 'SENT'
               AND rp.parent_user_id = auth.uid()
        )
    );

REVOKE ALL ON public.payment_submissions FROM anon;
REVOKE ALL ON public.payment_submissions FROM authenticated;
GRANT SELECT (id, invoice_id, parent_user_id, note, bukti_url, status,
              verified_by, verified_at, staff_note, created_at, updated_at)
    ON public.payment_submissions TO authenticated;
GRANT INSERT (invoice_id, parent_user_id, note, bukti_url)
    ON public.payment_submissions TO authenticated;

-- ===========================================================================
-- 3. verify_payment_submission() — the ONLY path to APPROVED/REJECTED (see
--    header). SECURITY DEFINER; verified_by forced to the caller's staff
--    row, so an env-allowlist admin session without a staff row cannot
--    decide — identical contract to decide_leave_request (migration 14).
-- ===========================================================================

CREATE OR REPLACE FUNCTION public.verify_payment_submission(
    p_submission_id UUID,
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
    v_verifier UUID := public.current_staff_id();
    v_row public.payment_submissions%ROWTYPE;
    v_status TEXT := upper(btrim(COALESCE(p_status, '')));
    v_notes TEXT := nullif(btrim(COALESCE(p_notes, '')), '');
BEGIN
    IF v_role IS NULL OR v_role NOT IN ('ADMIN', 'KEPALA_SEKOLAH') THEN
        RAISE EXCEPTION 'hanya admin atau kepala sekolah yang dapat memverifikasi konfirmasi pembayaran'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v_status NOT IN ('APPROVED', 'REJECTED') THEN
        RAISE EXCEPTION 'status verifikasi tidak valid'
            USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF v_status = 'REJECTED' AND v_notes IS NULL THEN
        RAISE EXCEPTION 'catatan wajib diisi saat menolak konfirmasi'
            USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF v_notes IS NOT NULL AND char_length(v_notes) > 1000 THEN
        RAISE EXCEPTION 'catatan verifikasi maksimal 1000 karakter'
            USING ERRCODE = 'string_data_right_truncation';
    END IF;

    UPDATE public.payment_submissions ps
       SET status = v_status,
           verified_by = v_verifier,
           verified_at = NOW(),
           staff_note = v_notes,
           updated_at = NOW()
     WHERE ps.id = p_submission_id
       AND ps.status = 'PENDING'
    RETURNING ps.* INTO v_row;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'konfirmasi tidak ditemukan atau sudah diverifikasi'
            USING ERRCODE = 'no_data_found';
    END IF;

    RETURN jsonb_build_object(
        'id', v_row.id,
        'status', v_row.status,
        'invoice_id', v_row.invoice_id,
        'verified_by', v_row.verified_by,
        'verified_at', v_row.verified_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_payment_submission(UUID, TEXT, TEXT)
    FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_payment_submission(UUID, TEXT, TEXT)
    TO authenticated;

-- ===========================================================================
-- 4. Storage — private `payment-proofs` bucket, image-only. No
--    storage.objects policies: service_role only (mirrors ppdb-documents).
-- ===========================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'payment-proofs',
    'payment-proofs',
    FALSE,
    4194304,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Rollback (manual — drops only what this migration added):
--
--   DELETE FROM storage.buckets WHERE id = 'payment-proofs';
--     (only after the bucket is emptied through the Storage API —
--      storage.protect_delete blocks raw storage.objects deletes)
--   DROP POLICY IF EXISTS "Parents read own submissions; leaders read all"
--       ON public.payment_submissions;
--   DROP POLICY IF EXISTS "Parents submit proof for own payable invoice"
--       ON public.payment_submissions;
--   DROP FUNCTION IF EXISTS public.verify_payment_submission(UUID, TEXT, TEXT);
--   REVOKE SELECT (id, invoice_id, parent_user_id, note, bukti_url, status,
--                  verified_by, verified_at, staff_note, created_at, updated_at)
--       ON public.payment_submissions FROM authenticated;
--   REVOKE INSERT (invoice_id, parent_user_id, note, bukti_url)
--       ON public.payment_submissions FROM authenticated;
--   DROP TABLE IF EXISTS public.payment_submissions;
--
-- Notes:
--   - anon never received privileges, so nothing needs restoring there;
--     invoices/invoice_payments/staff are untouched.
--   - Grant-drift snapshot, if needed:
--       SELECT grantee, privilege_type, column_name
--         FROM information_schema.column_privileges
--        WHERE table_schema='public' AND table_name='payment_submissions';
-- ---------------------------------------------------------------------------
