import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  PaymentSubmission,
  ParentPaymentSubmission,
} from '../../types/payment-submissions.ts'

export class SubmissionDataError extends Error {}

/* The injected client keeps this layer unit-testable and lets callers pick
   the trust level:
   - Parent reads + the parent INSERT run on the cookie-aware auth client
     (`authenticated`) so the migration-18 RLS does the scoping — same
     belt-and-braces pattern as lib/billing/parent.ts.
   - The leader queue + verification reads run on whichever client
     staffDataClient() picked (auth client for real staff rows — the
     surface the live RLS tests prove — service role for admin-fallback).
   Invoice/registration enrichment for the queue is a separate service-role
   read because leaders hold no authenticated row grants on those tables
   (migration-13 discipline). */
type QueryClient = Pick<SupabaseClient, 'from'>

/* Exactly the columns the parent UI needs — a subset of the migration-18
   SELECT grant. verified_by stays unread here: the parent sees the outcome
   (status + staff_note + verified_at), not the verifier's staff UUID. */
const PARENT_SUBMISSION_COLUMNS =
  'id, created_at, invoice_id, note, status, verified_at, staff_note'

/* The queue needs every column except the internal seed_tag marker. */
const SUBMISSION_COLUMNS =
  'id, created_at, updated_at, invoice_id, parent_user_id, note, bukti_url, ' +
  'status, verified_by, verified_at, staff_note'

/* Own submissions on one invoice — RLS scopes to the caller's rows anyway;
   the parent_user_id filter documents intent like listParentInvoices. */
export async function listParentSubmissions(
  client: QueryClient,
  parentUserId: string,
  invoiceId: string
): Promise<ParentPaymentSubmission[]> {
  const { data, error } = await client
    .from('payment_submissions')
    .select(PARENT_SUBMISSION_COLUMNS)
    .eq('invoice_id', invoiceId)
    .eq('parent_user_id', parentUserId)
    .order('created_at', { ascending: false })
    .limit(20)
  if (error) throw new SubmissionDataError(error.message)
  return (data ?? []) as ParentPaymentSubmission[]
}

/* The leader verification queue: PENDING submissions oldest-first. Under a
   staff session this runs as `authenticated` so the leader SELECT policy is
   the enforcement; under admin-fallback it runs as service_role. */
export async function listSubmissionQueue(
  client: QueryClient,
  limit = 100
): Promise<PaymentSubmission[]> {
  const { data, error } = await client
    .from('payment_submissions')
    .select(SUBMISSION_COLUMNS)
    .eq('status', 'PENDING')
    .order('created_at', { ascending: true })
    .limit(limit)
  if (error) throw new SubmissionDataError(error.message)
  return (data ?? []) as unknown as PaymentSubmission[]
}

/* Recently decided submissions for the leader view — newest decisions
   first, with the verifier's name via the staff FK (same embed as
   leave_requests.decider). */
export interface DecidedSubmission extends PaymentSubmission {
  verifier: { full_name: string } | null
}

export async function listDecidedSubmissions(
  client: QueryClient,
  limit = 15
): Promise<DecidedSubmission[]> {
  const { data, error } = await client
    .from('payment_submissions')
    .select(`${SUBMISSION_COLUMNS}, verifier:verified_by(full_name)`)
    .neq('status', 'PENDING')
    .order('verified_at', { ascending: false })
    .limit(limit)
  if (error) throw new SubmissionDataError(error.message)
  return (data ?? []) as unknown as DecidedSubmission[]
}

export async function getPaymentSubmission(
  client: QueryClient,
  id: string
): Promise<PaymentSubmission | null> {
  const { data, error } = await client
    .from('payment_submissions')
    .select(SUBMISSION_COLUMNS)
    .eq('id', id)
    .maybeSingle()
  if (error) throw new SubmissionDataError(error.message)
  return (data as unknown as PaymentSubmission | null) ?? null
}

export interface NewSubmissionInput {
  invoiceId: string
  parentUserId: string
  note: string | null
  buktiUrl: string
}

/* The parent INSERT deliberately runs on the caller's AUTH client: the
   "Parents submit proof for own payable invoice" policy re-checks
   parent_user_id = auth.uid() AND the invoice's SENT + linked-registration
   conditions inside Postgres, so a forged invoice_id dies there even if
   the app's own checks regress. The partial unique index is the backstop
   against double-submit races — translate it to the same message the form
   already shows. */
export async function insertPaymentSubmission(
  client: QueryClient,
  input: NewSubmissionInput
): Promise<PaymentSubmission> {
  const { data, error } = await client
    .from('payment_submissions')
    .insert({
      invoice_id: input.invoiceId,
      parent_user_id: input.parentUserId,
      note: input.note,
      bukti_url: input.buktiUrl,
    })
    .select(SUBMISSION_COLUMNS)
    .single()
  if (error) {
    if (error.code === '23505') {
      throw new SubmissionDataError(
        'Konfirmasi sebelumnya untuk tagihan ini masih menunggu verifikasi.'
      )
    }
    throw new SubmissionDataError(error.message)
  }
  return data as unknown as PaymentSubmission
}

/* ------------------------------------------------------------------ queue
   enrichment (service-role reads — see header) */

export interface SubmissionInvoiceLabel {
  id: string
  invoice_number: string
  title: string
  amount_idr: number
  status: string
  registration_id: string
}

export interface SubmissionRegistrationLabel {
  registration_number: string
  child_full_name: string
  parent_name: string
}

/* Billing labels for the verification queue — invoices + their
   registration labels + recorded-payment totals. Always a service-role
   read: leaders have no authenticated row grants on invoices/registrations
   by design, and this is display data, not the RLS boundary. */
export async function submissionInvoiceLabels(
  client: QueryClient,
  invoiceIds: string[]
): Promise<
  Map<string, { invoice: SubmissionInvoiceLabel; registration: SubmissionRegistrationLabel | null; paidIdr: number }>
> {
  const labels = new Map<
    string,
    { invoice: SubmissionInvoiceLabel; registration: SubmissionRegistrationLabel | null; paidIdr: number }
  >()
  if (invoiceIds.length === 0) return labels

  const { data: invoiceRows, error: invoiceError } = await client
    .from('invoices')
    .select('id, invoice_number, title, amount_idr, status, registration_id')
    .in('id', invoiceIds)
  if (invoiceError) throw new SubmissionDataError(invoiceError.message)
  const invoices = (invoiceRows ?? []) as SubmissionInvoiceLabel[]

  const registrationIds = [...new Set(invoices.map((i) => i.registration_id))]
  const { data: regRows, error: regError } = await client
    .from('registrations')
    .select('id, registration_number, child_full_name, parent_name')
    .in('id', registrationIds)
  if (regError) throw new SubmissionDataError(regError.message)
  const regs = new Map(
    ((regRows ?? []) as (SubmissionRegistrationLabel & { id: string })[]).map((r) => [r.id, r])
  )

  const { data: payRows, error: payError } = await client
    .from('invoice_payments')
    .select('invoice_id, amount_idr')
    .in('invoice_id', invoiceIds)
  if (payError) throw new SubmissionDataError(payError.message)
  const paid = new Map<string, number>()
  for (const row of payRows ?? []) {
    const p = row as { invoice_id: string; amount_idr: number }
    paid.set(p.invoice_id, (paid.get(p.invoice_id) ?? 0) + p.amount_idr)
  }

  for (const invoice of invoices) {
    labels.set(invoice.id, {
      invoice,
      registration: regs.get(invoice.registration_id) ?? null,
      paidIdr: paid.get(invoice.id) ?? 0,
    })
  }
  return labels
}
