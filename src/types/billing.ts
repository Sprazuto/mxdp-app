/* Row shapes mirror supabase/migrations/08_billing_invoices.sql
   column-for-column; keep in sync with the migration. */

export const INVOICE_STATUSES = ['DRAFT', 'SENT', 'PAID', 'VOID'] as const
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number]

/* Display-only extra state: never stored — derived from SENT + due_date. */
export type InvoiceDisplayStatus = InvoiceStatus | 'OVERDUE'

export const PAYMENT_METHODS = ['CASH', 'TRANSFER', 'OTHER'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

export interface Invoice {
  id: string
  created_at: string
  invoice_number: string
  registration_id: string
  title: string
  description: string | null
  amount_idr: number
  due_date: string
  status: InvoiceStatus
  /* Admin audit columns — internal only, NOT in the parent column grant. */
  created_by: string | null
  status_changed_by: string | null
}

export interface InvoicePayment {
  id: string
  created_at: string
  invoice_id: string
  amount_idr: number
  paid_on: string
  method: PaymentMethod
  note: string | null
  recorded_by: string | null
}

/* Admin list/detail view: the invoice joined to the registration labels the
   admin needs, plus the recorded-payment tally. */
export interface InvoiceSummary extends Invoice {
  registration_number: string
  child_full_name: string
  paid_idr: number
}

/* Parent-facing invoice: exactly the columns migration 08 grants to the
   `authenticated` role on public.invoices, plus the linked registration's
   display labels. The admin audit columns (created_by, status_changed_by)
   are deliberately absent — this is the full parent-visible surface. */
export interface ParentInvoice {
  id: string
  created_at: string
  invoice_number: string
  registration_id: string
  title: string
  description: string | null
  amount_idr: number
  due_date: string
  status: InvoiceStatus
  registration_number: string
  child_full_name: string
  child_nickname: string | null
}

/* Parent-facing payment: the migration-08 column grant minus recorded_by
   (admin user UUID — internal audit, never a parent payload). */
export type ParentInvoicePayment = Omit<InvoicePayment, 'recorded_by'>
