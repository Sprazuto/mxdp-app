import type { SupabaseClient } from '@supabase/supabase-js'
import { listLinkedRegistrationIds, ParentDataError } from '../parent/data.ts'
import type {
  Invoice,
  ParentInvoice,
  ParentInvoicePayment,
} from '../../types/billing.ts'

/* A parent's billing reads run through the cookie-aware auth client as the
   `authenticated` role — migration-08 RLS plus the column-scoped SELECT
   grants do the scoping. The explicit registration_ids filter below is
   belt-and-braces on top of the "Linked parents read published invoices"
   policy, exactly like listLinkedRegistrations: parentUserId must always
   come from auth.getUser() — never from request input. */

type QueryClient = Pick<SupabaseClient, 'from'>

/* Exactly the columns migration 08 grants to the `authenticated` role —
   the admin audit columns (created_by, status_changed_by on invoices and
   recorded_by on invoice_payments) are deliberately absent: an admin user
   UUID must never reach a parent payload, not even via select(*). */
const PARENT_INVOICE_COLUMNS =
  'id, created_at, invoice_number, registration_id, title, description, amount_idr, due_date, status'
const PARENT_PAYMENT_COLUMNS =
  'id, created_at, invoice_id, amount_idr, paid_on, method, note'

/* The row shape the parent column grant actually returns. */
type ParentInvoiceRow = Omit<Invoice, 'created_by' | 'status_changed_by'>

/* Non-DRAFT only, both in the query AND the app-side filter: even if the
   policy or this query ever regressed, an unpublished invoice still cannot
   surface to a parent. */
const VISIBLE_STATUSES = ['SENT', 'PAID', 'VOID'] as const

function isParentVisible(invoice: ParentInvoiceRow): boolean {
  return (VISIBLE_STATUSES as readonly string[]).includes(invoice.status)
}

async function visibleInvoices(
  client: QueryClient,
  registrationIds: string[]
): Promise<ParentInvoiceRow[]> {
  if (registrationIds.length === 0) return []
  const { data, error } = await client
    .from('invoices')
    .select(PARENT_INVOICE_COLUMNS)
    .in('registration_id', registrationIds)
    .neq('status', 'DRAFT')
    .order('due_date', { ascending: false })
  if (error) throw new ParentDataError(error.message)
  return ((data ?? []) as ParentInvoiceRow[]).filter(isParentVisible)
}

async function linkedLabels(
  client: QueryClient,
  registrationIds: string[]
): Promise<Map<string, { registration_number: string; child_full_name: string; child_nickname: string | null }>> {
  const labels = new Map<
    string,
    { registration_number: string; child_full_name: string; child_nickname: string | null }
  >()
  if (registrationIds.length === 0) return labels
  const { data, error } = await client
    .from('registrations')
    .select('id, registration_number, child_full_name, child_nickname')
    .in('id', registrationIds)
  if (error) throw new ParentDataError(error.message)
  for (const row of data ?? []) {
    const r = row as {
      id: string
      registration_number: string
      child_full_name: string
      child_nickname: string | null
    }
    labels.set(r.id, {
      registration_number: r.registration_number,
      child_full_name: r.child_full_name,
      child_nickname: r.child_nickname,
    })
  }
  return labels
}

function toParentInvoice(
  invoice: ParentInvoiceRow,
  labels: Map<string, { registration_number: string; child_full_name: string; child_nickname: string | null }>
): ParentInvoice {
  const reg = labels.get(invoice.registration_id)
  return {
    ...invoice,
    registration_number: reg?.registration_number ?? '—',
    child_full_name: reg?.child_full_name ?? '—',
    child_nickname: reg?.child_nickname ?? null,
  }
}

export async function listParentInvoices(
  client: QueryClient,
  parentUserId: string
): Promise<ParentInvoice[]> {
  const ids = await listLinkedRegistrationIds(client, parentUserId)
  const [invoices, labels] = await Promise.all([
    visibleInvoices(client, ids),
    linkedLabels(client, ids),
  ])
  return invoices.map((invoice) => toParentInvoice(invoice, labels))
}

export interface ParentInvoiceDetail {
  invoice: ParentInvoice
  payments: ParentInvoicePayment[]
}

/* Detail read: the invoice must resolve inside the caller's own linked
   registrations — anything else is indistinguishable from not-found, so
   callers render 404 and no existence detail leaks. */
export async function getParentInvoice(
  client: QueryClient,
  parentUserId: string,
  invoiceId: string
): Promise<ParentInvoiceDetail | null> {
  const ids = await listLinkedRegistrationIds(client, parentUserId)
  if (ids.length === 0) return null
  const { data, error } = await client
    .from('invoices')
    .select(PARENT_INVOICE_COLUMNS)
    .eq('id', invoiceId)
    .in('registration_id', ids)
    .neq('status', 'DRAFT')
    .maybeSingle()
  if (error) throw new ParentDataError(error.message)
  const invoice = (data as ParentInvoiceRow | null) ?? null
  if (!invoice || !isParentVisible(invoice)) return null

  const labels = await linkedLabels(client, [invoice.registration_id])
  const { data: paymentRows, error: paymentsError } = await client
    .from('invoice_payments')
    .select(PARENT_PAYMENT_COLUMNS)
    .eq('invoice_id', invoice.id)
    .order('paid_on', { ascending: false })
  if (paymentsError) throw new ParentDataError(paymentsError.message)

  return {
    invoice: toParentInvoice(invoice, labels),
    payments: (paymentRows ?? []) as ParentInvoicePayment[],
  }
}
