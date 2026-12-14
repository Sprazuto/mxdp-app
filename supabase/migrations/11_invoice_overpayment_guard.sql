-- Migration: 11_invoice_overpayment_guard.sql
-- Description: Atomic DB-level overpayment guard for invoice_payments —
--   closes the race where two concurrent admin payment recordings each pass
--   the app-layer "recorded total + new amount <= invoice amount" check and
--   jointly exceed the invoice total.
--
-- What changed vs migration 08's guard:
--   - INSERT: after the existing SENT-only check, the trigger now locks the
--     parent invoice row FOR UPDATE (serializing concurrent payments on the
--     same invoice), sums the invoice's recorded payments, and refuses the
--     insert with SQLSTATE 23514 / 'payment_exceeds_balance' when the new
--     total would exceed invoices.amount_idr. A second transaction blocked
--     on the lock re-reads under READ COMMITTED after the winner commits,
--     so it always sums the committed truth.
--   - UPDATE: unchanged end state — still refused with 'payment_immutable'
--     (corrections stay DELETE + re-record) — but when amount_idr or
--     invoice_id would move, the same lock+sum check runs first so an
--     overpaying update surfaces 'payment_exceeds_balance'.
--   - DELETE: unchanged (only while the invoice is SENT or PAID).
--
-- Locking notes:
--   - FOR UPDATE on the invoice row is the narrowest correct lock: payments
--     on *different* invoices never block each other; a payment insert and
--     an admin status transition contend on the same row, which is correct —
--     the transition should not interleave with a balance recheck.
--   - The trigger raises before returning, so a refused write changes
--     nothing; there is no partial state to roll back.
--
-- Preserved from 08: SENT-only inserts, immutable payments, SENT/PAID-only
-- deletes, the invoice lifecycle trigger, the parent SELECT policies/grants,
-- and the app-layer auto-PAID transition (SENT → PAID stays allowed).
--
-- Idempotent: CREATE OR REPLACE / DROP … IF EXISTS; re-running is a no-op.
--
-- NOT YET APPLIED — apply remotely via Supabase Management API
--   POST /v1/projects/<ref>/database/query
-- (same method as migrations 03-10 — do not `supabase link`).

CREATE OR REPLACE FUNCTION public.enforce_invoice_payment_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    inv_status TEXT;
    inv_amount BIGINT;
    paid_total BIGINT;
BEGIN
    -- Lock the parent invoice row first so concurrent payments on the same
    -- invoice serialize here; the second contender re-reads the committed
    -- payment set after the lock is released. NEW.invoice_id on UPDATE.
    IF TG_OP <> 'DELETE' THEN
        SELECT status, amount_idr INTO inv_status, inv_amount
          FROM public.invoices
         WHERE id = NEW.invoice_id
         FOR UPDATE;
    ELSE
        SELECT status INTO inv_status
          FROM public.invoices
         WHERE id = OLD.invoice_id;
    END IF;

    IF TG_OP = 'INSERT' THEN
        IF inv_status IS DISTINCT FROM 'SENT' THEN
            RAISE EXCEPTION 'invoice_not_payable: payments require a SENT invoice'
                USING ERRCODE = '23514';
        END IF;
        SELECT COALESCE(SUM(amount_idr), 0) INTO paid_total
          FROM public.invoice_payments
         WHERE invoice_id = NEW.invoice_id;
        IF paid_total + NEW.amount_idr > inv_amount THEN
            RAISE EXCEPTION 'payment_exceeds_balance: payment of % exceeds open balance of % on invoice %',
                NEW.amount_idr, inv_amount - paid_total, NEW.invoice_id
                USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        -- Payments stay immutable, but a money-field move is re-checked
        -- under the same lock first so an overpaying update is reported as
        -- payment_exceeds_balance rather than the generic refusal.
        IF NEW.invoice_id IS DISTINCT FROM OLD.invoice_id
           OR NEW.amount_idr IS DISTINCT FROM OLD.amount_idr THEN
            SELECT COALESCE(SUM(amount_idr), 0) INTO paid_total
              FROM public.invoice_payments
             WHERE invoice_id = NEW.invoice_id
               AND id <> OLD.id;
            IF inv_amount IS NOT NULL AND paid_total + NEW.amount_idr > inv_amount THEN
                RAISE EXCEPTION 'payment_exceeds_balance: payment of % exceeds open balance of % on invoice %',
                    NEW.amount_idr, inv_amount - paid_total, NEW.invoice_id
                    USING ERRCODE = '23514';
            END IF;
        END IF;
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
-- Rollback (manual — restores the migration-08 version of the guard):
--
--   Re-apply the enforce_invoice_payment_guard function body and the
--   invoice_payment_guard trigger definition from
--   supabase/migrations/08_billing_invoices.sql (lines 154-191). That body
--   has no balance check; re-running 08's CREATE OR REPLACE + DROP/CREATE
--   TRIGGER pair is itself idempotent.
--
-- Notes:
--   - No table, policy or grant changes ship in this migration, so nothing
--     else needs restoring.
--   - Reverting removes the atomic overpayment guard — only do it with a
--     replacement control in place.
-- ---------------------------------------------------------------------------
