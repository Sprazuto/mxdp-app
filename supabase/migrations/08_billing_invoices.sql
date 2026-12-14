-- Migration: 08_billing_invoices.sql
-- Description: Internal tuition billing — admin-managed invoices plus manual
--   payment recording, with read-only visibility for linked parents.
--
-- Scope guardrails (deliberate):
--   - No payment gateway, no parent-initiated payment, no webhook surface.
--     Payments are ledger rows written ONLY by the service role when an
--     admin records money received by hand (cash/transfer confirmed offline).
--   - public.invoices rows are keyed to public.registrations so a parent sees
--     exactly the invoices of the children an admin linked to their account
--     (registration_parents, migration 07) — nothing else.
--   - anon/authenticated get SELECT only; the policies also hide DRAFT rows
--     so an unfinished invoice is never visible to parents, and the grants
--     are COLUMN-scoped (migration-07 discipline): the admin audit columns
--     created_by / status_changed_by / recorded_by never reach a parent
--     payload — the app layer selects the same explicit column lists.
--
-- State machine (enforced twice: app layer AND enforce_invoice_lifecycle):
--     DRAFT ──► SENT ──► PAID        (VOID is terminal)
--       │        │                    PAID ─► SENT is allowed ONLY so a
--       ▼        ▼                    deleted correction payment can reopen
--      VOID     VOID                  the invoice; the app restricts it to
--                                     that path.
--   Once an invoice leaves DRAFT its financial content (number, registration,
--   title, description, amount, due date) is frozen — corrections to a sent
--   invoice go through VOID + recreate, preserving the audit trail.
--
-- Payment integrity (enforce_invoice_payment_guard):
--   - INSERT only while the parent invoice is SENT (never on DRAFT — a
--     payment against an unpublished invoice, never on PAID/VOID).
--   - UPDATE is refused outright: corrections are DELETE + re-record so the
--     ledger keeps a visible trail.
--   - DELETE only while the invoice is SENT or PAID (a VOID invoice is
--     frozen; its ledger reads as history).
--
-- Idempotent: IF NOT EXISTS / CREATE OR REPLACE / DROP … IF EXISTS and
-- repeatable GRANT/REVOKE; re-running is a no-op.
--
-- NOT YET APPLIED — apply remotely via Supabase Management API
--   POST /v1/projects/<ref>/database/query
-- (same method as migrations 03-07 — do not `supabase link`).

CREATE TABLE IF NOT EXISTS public.invoices (
    id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    invoice_number TEXT NOT NULL UNIQUE,
    registration_id UUID NOT NULL REFERENCES public.registrations(id) ON DELETE RESTRICT,
    title TEXT NOT NULL,
    description TEXT,
    -- Whole rupiah, positive. BIGINT (not NUMERIC) so fractional/negative
    -- amounts are impossible at the type level; the app layer validates
    -- bounds before writes anyway.
    amount_idr BIGINT NOT NULL CHECK (amount_idr > 0),
    due_date DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'DRAFT'
        CHECK (status IN ('DRAFT', 'SENT', 'PAID', 'VOID')),
    -- Audit trail: which admin account created the invoice / last moved its
    -- status. NULL when that admin user is later deleted. Internal only —
    -- not part of the parent column grant below.
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    status_changed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.invoice_payments (
    id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
    amount_idr BIGINT NOT NULL CHECK (amount_idr > 0),
    paid_on DATE NOT NULL,
    method TEXT NOT NULL CHECK (method IN ('CASH', 'TRANSFER', 'OTHER')),
    note TEXT,
    -- Audit trail: which admin account recorded the payment. NULL when the
    -- recording admin user is later deleted.
    recorded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_invoices_registration
    ON public.invoices (registration_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status
    ON public.invoices (status);
CREATE INDEX IF NOT EXISTS idx_invoices_due_date
    ON public.invoices (due_date);
CREATE INDEX IF NOT EXISTS idx_invoice_payments_invoice
    ON public.invoice_payments (invoice_id);

-- ---------------------------------------------------------------------------
-- Lifecycle guard (invoices): forward-only transitions, terminal VOID,
-- financial fields frozen once the invoice leaves DRAFT, and only DRAFT
-- invoices may be deleted. A trigger raise aborts the statement, so a denied
-- transition/delete changes nothing.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.enforce_invoice_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.status <> 'DRAFT' THEN
            RAISE EXCEPTION 'invoice_not_draft: only DRAFT invoices can be deleted'
                USING ERRCODE = '23514';
        END IF;
        RETURN OLD;
    END IF;

    -- UPDATE: transition allowlist. PAID -> SENT exists only for the payment
    -- correction path (delete a payment, invoice reopens); VOID is terminal.
    IF OLD.status = 'DRAFT' AND NEW.status NOT IN ('DRAFT', 'SENT', 'VOID') THEN
        RAISE EXCEPTION 'invoice_transition: DRAFT may only become SENT or VOID'
            USING ERRCODE = '23514';
    END IF;
    IF OLD.status = 'SENT' AND NEW.status NOT IN ('SENT', 'PAID', 'VOID') THEN
        RAISE EXCEPTION 'invoice_transition: SENT may only become PAID or VOID'
            USING ERRCODE = '23514';
    END IF;
    IF OLD.status = 'PAID' AND NEW.status NOT IN ('PAID', 'SENT') THEN
        RAISE EXCEPTION 'invoice_transition: PAID may only reopen to SENT'
            USING ERRCODE = '23514';
    END IF;
    IF OLD.status = 'VOID' AND NEW.status <> 'VOID' THEN
        RAISE EXCEPTION 'invoice_transition: VOID is terminal'
            USING ERRCODE = '23514';
    END IF;

    -- Content freeze: once parents can see it, the money fields do not move.
    IF OLD.status <> 'DRAFT' AND (
        NEW.invoice_number  IS DISTINCT FROM OLD.invoice_number  OR
        NEW.registration_id IS DISTINCT FROM OLD.registration_id OR
        NEW.title           IS DISTINCT FROM OLD.title           OR
        NEW.description     IS DISTINCT FROM OLD.description     OR
        NEW.amount_idr      IS DISTINCT FROM OLD.amount_idr      OR
        NEW.due_date        IS DISTINCT FROM OLD.due_date
    ) THEN
        RAISE EXCEPTION 'invoice_frozen: invoice content is immutable after DRAFT'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS invoice_lifecycle ON public.invoices;
CREATE TRIGGER invoice_lifecycle
    BEFORE UPDATE OR DELETE ON public.invoices
    FOR EACH ROW EXECUTE FUNCTION public.enforce_invoice_lifecycle();

-- ---------------------------------------------------------------------------
-- Payment guard (invoice_payments): payments can only be added to a SENT
-- invoice, are immutable once recorded, and can only be removed while the
-- invoice is SENT or PAID (the app then reopens PAID -> SENT).
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.enforce_invoice_payment_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    inv_status TEXT;
BEGIN
    SELECT status INTO inv_status
      FROM public.invoices
     WHERE id = COALESCE(NEW.invoice_id, OLD.invoice_id);

    IF TG_OP = 'INSERT' THEN
        IF inv_status IS DISTINCT FROM 'SENT' THEN
            RAISE EXCEPTION 'invoice_not_payable: payments require a SENT invoice'
                USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        RAISE EXCEPTION 'payment_immutable: delete and re-record instead'
            USING ERRCODE = '23514';
    END IF;

    -- DELETE
    IF inv_status NOT IN ('SENT', 'PAID') THEN
        RAISE EXCEPTION 'invoice_frozen: payments on this invoice cannot be removed'
            USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS invoice_payment_guard ON public.invoice_payments;
CREATE TRIGGER invoice_payment_guard
    BEFORE INSERT OR UPDATE OR DELETE ON public.invoice_payments
    FOR EACH ROW EXECUTE FUNCTION public.enforce_invoice_payment_guard();

-- ---------------------------------------------------------------------------
-- Row-level access for parents (mirrors migration 07's shape):
--   - invoices: SELECT only, own linked registrations, never DRAFT.
--   - invoice_payments: SELECT only, on invoices the parent can already see.
--   - No INSERT/UPDATE/DELETE grant or policy for any public role: every
--     write flows through the service role behind requireAdmin().
-- ---------------------------------------------------------------------------

ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Linked parents read published invoices" ON public.invoices;
CREATE POLICY "Linked parents read published invoices"
    ON public.invoices
    FOR SELECT
    TO authenticated
    USING (
        status <> 'DRAFT'
        AND EXISTS (
            SELECT 1 FROM public.registration_parents rp
            WHERE rp.registration_id = invoices.registration_id
              AND rp.parent_user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "Linked parents read payments of visible invoices" ON public.invoice_payments;
CREATE POLICY "Linked parents read payments of visible invoices"
    ON public.invoice_payments
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
              FROM public.invoices i
              JOIN public.registration_parents rp
                ON rp.registration_id = i.registration_id
             WHERE i.id = invoice_payments.invoice_id
               AND i.status <> 'DRAFT'
               AND rp.parent_user_id = auth.uid()
        )
    );

REVOKE ALL ON public.invoices FROM anon;
REVOKE ALL ON public.invoices FROM authenticated;
-- Column-scoped grant (migration-07 discipline): the admin audit columns
-- created_by / status_changed_by are intentionally excluded so they can
-- never reach a parent payload, even via select(*).
GRANT SELECT (id, created_at, invoice_number, registration_id, title,
              description, amount_idr, due_date, status)
    ON public.invoices TO authenticated;

REVOKE ALL ON public.invoice_payments FROM anon;
REVOKE ALL ON public.invoice_payments FROM authenticated;
-- recorded_by (admin user UUID) is excluded for the same reason.
GRANT SELECT (id, created_at, invoice_id, amount_idr, paid_on, method, note)
    ON public.invoice_payments TO authenticated;

-- ---------------------------------------------------------------------------
-- Rollback (manual — drops only what this migration added):
--
--   DROP POLICY IF EXISTS "Linked parents read published invoices" ON public.invoices;
--   DROP POLICY IF EXISTS "Linked parents read payments of visible invoices" ON public.invoice_payments;
--   DROP TRIGGER IF EXISTS invoice_payment_guard ON public.invoice_payments;
--   DROP TRIGGER IF EXISTS invoice_lifecycle ON public.invoices;
--   DROP FUNCTION IF EXISTS public.enforce_invoice_payment_guard;
--   DROP FUNCTION IF EXISTS public.enforce_invoice_lifecycle;
--   REVOKE SELECT (id, created_at, invoice_id, amount_idr, paid_on, method, note)
--       ON public.invoice_payments FROM authenticated;
--   REVOKE SELECT (id, created_at, invoice_number, registration_id, title,
--                  description, amount_idr, due_date, status)
--       ON public.invoices FROM authenticated;
--   DROP TABLE IF EXISTS public.invoice_payments;   -- before invoices (FK)
--   DROP TABLE IF EXISTS public.invoices;
--
-- Notes:
--   - Dropping public.invoices is blocked by ON DELETE RESTRICT only while
--     payments reference it — drop invoice_payments first, as above.
--   - anon never received privileges on these tables, so nothing needs to be
--     restored there; registration_parents/registrations are untouched.
--   - If the live project accumulated grant drift beyond the documented
--     baseline, snapshot first:
--       SELECT grantee, privilege_type, table_name
--         FROM information_schema.role_table_grants
--        WHERE table_schema='public' AND table_name IN
--              ('invoices','invoice_payments');
-- ---------------------------------------------------------------------------
