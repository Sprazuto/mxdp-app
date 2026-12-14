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

/* Parent-facing invoice: everything the authenticated role may read under
   the migration-08 policy, plus the linked registration's display labels. */
export interface ParentInvoice extends Invoice {
  registration_number: string
  child_full_name: string
  child_nickname: string | null
}
