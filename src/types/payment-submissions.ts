/* Row shapes mirror supabase/migrations/18_payment_submissions.sql
   column-for-column; keep in sync with the migration. */

import type { InvoiceStatus } from './billing.ts'

export const SUBMISSION_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const
export type PaymentSubmissionStatus = (typeof SUBMISSION_STATUSES)[number]

export interface PaymentSubmission {
  id: string
  created_at: string
  updated_at: string
  invoice_id: string
  parent_user_id: string
  note: string | null
  /* Object path inside the private `payment-proofs` bucket — never a public
     URL. Reads go through short-lived signed URLs (service role). */
  bukti_url: string
  status: PaymentSubmissionStatus
  /* staff.id of the verifying leader — internal audit, only meaningful on
     decided rows (the CHECK keeps the triple consistent). */
  verified_by: string | null
  verified_at: string | null
  staff_note: string | null
}

/* The column set granted to `authenticated` — everything except the
   internal seed_tag marker. verified_by is exposed for the same reason
   leave_requests.decided_by is: the requester may see who decided, the
   queue embeds the verifier's name. */
export type VisiblePaymentSubmission = Omit<PaymentSubmission, never>

/* Parent-facing view: own submissions only (RLS) — the row minus the
   storage internals the parent does not need rendered. */
export type ParentPaymentSubmission = Pick<
  PaymentSubmission,
  'id' | 'created_at' | 'invoice_id' | 'note' | 'status' | 'verified_at' | 'staff_note'
>

/* Leader queue row: the submission joined to the billing labels the
   verifier needs. Invoice/registration fields come from a service-role
   read (leaders hold no authenticated row grants on invoices/registrations
   — migration-13 discipline), so they live here, not in the RLS path. */
export interface SubmissionQueueRow extends PaymentSubmission {
  invoice_number: string
  invoice_title: string
  amount_idr: number
  invoice_status: InvoiceStatus
  paid_idr: number
  registration_number: string
  child_full_name: string
  parent_name: string
}
