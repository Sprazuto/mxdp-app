import type { SupabaseClient } from '@supabase/supabase-js'
import { sanitizeSearch } from '../admin/access.ts'
import { ADMIN_PAGE_SIZE, type ListResult } from '../admin/data.ts'
import type {
  Invoice,
  InvoicePayment,
  InvoiceStatus,
  InvoiceSummary,
} from '../../types/billing.ts'
import {
  canTransitionInvoice,
  generateInvoiceNumber,
  paymentTotals,
  todayIso,
} from './core.ts'

export class BillingDataError extends Error {}

/* The injected client keeps this layer unit-testable with a stub and lets
   callers decide between service-role (production) or a fake (tests). Every
   function here is admin-side: callers run the service-role client after
   requireAdmin() — parent reads live in ./parent.ts. */
type QueryClient = Pick<SupabaseClient, 'from'>

interface Page<Row> {
  rows: Row[]
  total: number
  pageCount: number
}

/* Same overshoot-refetch contract as selectPage in lib/admin/data.ts. */
async function selectPage<Row>(
  build: () => {
    range: (from: number, to: number) => PromiseLike<{
      data: Row[] | null
      error: { message: string } | null
      count: number | null
    }>
  },
  page: number,
  pageSize: number
): Promise<Page<Row>> {
  const fetchRange = async (p: number) => {
    const from = (p - 1) * pageSize
    const { data, error, count } = await build().range(from, from + pageSize - 1)
    if (error) throw new BillingDataError(error.message)
    return { rows: data ?? [], total: count ?? 0 }
  }
  const { rows, total } = await fetchRange(page)
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  if (page > pageCount) {
    const again = await fetchRange(pageCount)
    return { rows: again.rows, total: again.total, pageCount }
  }
  return { rows, total, pageCount: Math.max(1, pageCount) }
}

/* OVERDUE is a derived display state, not a stored status: the filter maps
   to SENT + past due_date. `today` is injectable for tests. */
export interface InvoiceListQuery {
  status?: string
  search?: string
  page?: number
  today?: string
}

/* Resolve a search term against registration numbers first so "REG-2026-…"
   finds the invoice through its child, then OR it with the invoice's own
   columns. Bounded to keep the in-list small. */
async function matchingRegistrationIds(client: QueryClient, term: string): Promise<string[]> {
  if (!term) return []
  const { data, error } = await client
    .from('registrations')
    .select('id')
    .ilike('registration_number', `%${term}%`)
    .limit(50)
  if (error) throw new BillingDataError(error.message)
  return (data ?? []).map((row) => (row as { id: string }).id)
}

function filteredInvoices(
  client: QueryClient,
  status: string | undefined,
  term: string,
  regIds: string[],
  today: string
) {
  let query = client
    .from('invoices')
    .select('*', { count: 'exact' })
    .order('due_date', { ascending: false })
  if (status === 'OVERDUE') {
    query = query.eq('status', 'SENT').lt('due_date', today)
  } else if (status) {
    query = query.eq('status', status)
  }
  if (term) {
    const ors = [
      `invoice_number.ilike.%${term}%`,
      `title.ilike.%${term}%`,
      `description.ilike.%${term}%`,
    ]
    if (regIds.length > 0) ors.push(`registration_id.in.(${regIds.join(',')})`)
    query = query.or(ors.join(','))
  }
  return query
}

async function registrationLabels(
  client: QueryClient,
  registrationIds: string[]
): Promise<Map<string, { registration_number: string; child_full_name: string }>> {
  const labels = new Map<string, { registration_number: string; child_full_name: string }>()
  if (registrationIds.length === 0) return labels
  const { data, error } = await client
    .from('registrations')
    .select('id, registration_number, child_full_name')
    .in('id', registrationIds)
  if (error) throw new BillingDataError(error.message)
  for (const row of data ?? []) {
    const r = row as { id: string; registration_number: string; child_full_name: string }
    labels.set(r.id, {
      registration_number: r.registration_number,
      child_full_name: r.child_full_name,
    })
  }
  return labels
}

async function paidTotals(
  client: QueryClient,
  invoiceIds: string[]
): Promise<Map<string, number>> {
  const totals = new Map<string, number>()
  if (invoiceIds.length === 0) return totals
  const { data, error } = await client
    .from('invoice_payments')
    .select('invoice_id, amount_idr')
    .in('invoice_id', invoiceIds)
  if (error) throw new BillingDataError(error.message)
  for (const row of data ?? []) {
    const p = row as { invoice_id: string; amount_idr: number }
    totals.set(p.invoice_id, (totals.get(p.invoice_id) ?? 0) + p.amount_idr)
  }
  return totals
}

export async function listInvoices(
  client: QueryClient,
  { status, search, page = 1, today = todayIso() }: InvoiceListQuery,
  pageSize = ADMIN_PAGE_SIZE
): Promise<ListResult<InvoiceSummary>> {
  const term = sanitizeSearch(search ?? '')
  const regIds = term ? await matchingRegistrationIds(client, term) : []
  const result = await selectPage<Invoice>(
    () => filteredInvoices(client, status, term, regIds, today),
    page,
    pageSize
  )
  const [labels, paid] = await Promise.all([
    registrationLabels(client, [...new Set(result.rows.map((r) => r.registration_id))]),
    paidTotals(client, result.rows.map((r) => r.id)),
  ])
  return {
    rows: result.rows.map((invoice) => ({
      ...invoice,
      registration_number: labels.get(invoice.registration_id)?.registration_number ?? '—',
      child_full_name: labels.get(invoice.registration_id)?.child_full_name ?? '—',
      paid_idr: paid.get(invoice.id) ?? 0,
    })),
    total: result.total,
    page: Math.min(page, result.pageCount),
    pageSize,
    pageCount: result.pageCount,
  }
}

export async function getInvoice(client: QueryClient, id: string): Promise<Invoice | null> {
  const { data, error } = await client
    .from('invoices')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw new BillingDataError(error.message)
  return (data as Invoice | null) ?? null
}

export interface InvoiceBundle {
  invoice: Invoice
  registration: {
    registration_number: string
    child_full_name: string
    parent_name: string
    parent_phone: string
  } | null
  payments: InvoicePayment[]
}

export async function getInvoiceBundle(
  client: QueryClient,
  id: string
): Promise<InvoiceBundle | null> {
  const invoice = await getInvoice(client, id)
  if (!invoice) return null
  const [registrations, payments] = await Promise.all([
    registrationLabelsFull(client, [invoice.registration_id]),
    listInvoicePayments(client, invoice.id),
  ])
  return { invoice, registration: registrations.get(invoice.registration_id) ?? null, payments }
}

async function registrationLabelsFull(
  client: QueryClient,
  registrationIds: string[]
): Promise<Map<string, { registration_number: string; child_full_name: string; parent_name: string; parent_phone: string }>> {
  const labels = new Map<
    string,
    { registration_number: string; child_full_name: string; parent_name: string; parent_phone: string }
  >()
  if (registrationIds.length === 0) return labels
  const { data, error } = await client
    .from('registrations')
    .select('id, registration_number, child_full_name, parent_name, parent_phone')
    .in('id', registrationIds)
  if (error) throw new BillingDataError(error.message)
  for (const row of data ?? []) {
    const r = row as {
      id: string
      registration_number: string
      child_full_name: string
      parent_name: string
      parent_phone: string
    }
    labels.set(r.id, {
      registration_number: r.registration_number,
      child_full_name: r.child_full_name,
      parent_name: r.parent_name,
      parent_phone: r.parent_phone,
    })
  }
  return labels
}

export async function listInvoicePayments(
  client: QueryClient,
  invoiceId: string
): Promise<InvoicePayment[]> {
  const { data, error } = await client
    .from('invoice_payments')
    .select('*')
    .eq('invoice_id', invoiceId)
    .order('paid_on', { ascending: false })
  if (error) throw new BillingDataError(error.message)
  return (data ?? []) as InvoicePayment[]
}

/* Options for the invoice form's registration picker — recent registrations
   are the useful set; a school creates invoices right after admission. */
export const BILLABLE_REGISTRATIONS_LIMIT = 200

export interface BillableRegistration {
  id: string
  registration_number: string
  child_full_name: string
  parent_name: string
}

export async function listBillableRegistrations(
  client: QueryClient
): Promise<BillableRegistration[]> {
  const { data, error } = await client
    .from('registrations')
    .select('id, registration_number, child_full_name, parent_name')
    .order('created_at', { ascending: false })
    .limit(BILLABLE_REGISTRATIONS_LIMIT)
  if (error) throw new BillingDataError(error.message)
  return (data ?? []) as BillableRegistration[]
}

export interface NewInvoiceInput {
  registrationId: string
  title: string
  description: string | null
  amountIdr: number
  dueDate: string
  /* auth user id of the admin creating the invoice — audit column. */
  createdBy: string
}

const MAX_NUMBER_ATTEMPTS = 5
const UNIQUE_VIOLATION = '23505'

/* `generateNumber` is injectable so tests can force a collision and prove the
   retry loop without faking Postgres internals. */
export async function createInvoice(
  client: QueryClient,
  input: NewInvoiceInput,
  generateNumber: () => string = () => generateInvoiceNumber()
): Promise<Invoice> {
  for (let attempt = 0; attempt < MAX_NUMBER_ATTEMPTS; attempt++) {
    const { data, error } = await client
      .from('invoices')
      .insert({
        invoice_number: generateNumber(),
        registration_id: input.registrationId,
        title: input.title,
        description: input.description,
        amount_idr: input.amountIdr,
        due_date: input.dueDate,
        status: 'DRAFT',
        created_by: input.createdBy,
      })
      .select('*')
      .single()
    if (!error) return data as Invoice
    if (error && typeof error === 'object' && 'code' in error && error.code === UNIQUE_VIOLATION) {
      continue
    }
    throw new BillingDataError(error.message)
  }
  throw new BillingDataError('Gagal membuat nomor invoice unik. Coba lagi.')
}

export interface DraftInvoiceUpdate {
  title: string
  description: string | null
  amountIdr: number
  dueDate: string
}

/* Draft content edits are guarded twice: the .eq('status','DRAFT') filter and
   the invoice_frozen trigger — a raced publish turns the write into a clean
   error instead of corrupting a sent invoice. */
export async function updateInvoiceDraft(
  client: QueryClient,
  id: string,
  fields: DraftInvoiceUpdate
): Promise<void> {
  const { data, error } = await client
    .from('invoices')
    .update({
      title: fields.title,
      description: fields.description,
      amount_idr: fields.amountIdr,
      due_date: fields.dueDate,
    })
    .eq('id', id)
    .eq('status', 'DRAFT')
    .select('id')
  if (error) throw new BillingDataError(error.message)
  if (!data || data.length === 0) {
    throw new BillingDataError('Invoice bukan draf lagi — perubahan dibatalkan.')
  }
}

/* Status moves go through the transition allowlist in core.ts AND the
   conditional update below; the DB trigger is the final backstop. `expected`
   makes the write optimistic: a concurrent admin who already moved the
   invoice yields zero rows, surfaced as a clean error. */
export async function transitionInvoice(
  client: QueryClient,
  id: string,
  expected: InvoiceStatus,
  to: InvoiceStatus,
  changedBy: string
): Promise<void> {
  if (!canTransitionInvoice(expected, to)) {
    throw new BillingDataError(`Transisi status ${expected} → ${to} tidak diizinkan.`)
  }
  const { data, error } = await client
    .from('invoices')
    .update({ status: to, status_changed_by: changedBy })
    .eq('id', id)
    .eq('status', expected)
    .select('id')
  if (error) throw new BillingDataError(error.message)
  if (!data || data.length === 0) {
    throw new BillingDataError('Status invoice sudah berubah — muat ulang halaman.')
  }
}

export async function deleteDraftInvoice(client: QueryClient, id: string): Promise<void> {
  const { data, error } = await client
    .from('invoices')
    .delete()
    .eq('id', id)
    .eq('status', 'DRAFT')
    .select('id')
  if (error) throw new BillingDataError(error.message)
  if (!data || data.length === 0) {
    throw new BillingDataError('Hanya invoice draf yang dapat dihapus.')
  }
}

export interface NewPaymentInput {
  amountIdr: number
  paidOn: string
  method: string
  note: string | null
}

/* Manual payment recording — admin-only, offline money. The DB trigger
   refuses inserts unless the invoice is SENT; we check first so the form
   gets a clean error. The recorded total is also bounded by the invoice
   amount — there is no overpayment/refund concept in this ledger — so the
   form re-verifies coverage before writing. After inserting, the invoice
   auto-closes to PAID once the recorded total covers the amount
   (conditional update keeps it race-safe). */
export async function recordPayment(
  client: QueryClient,
  invoice: Invoice,
  payment: NewPaymentInput,
  recordedBy: string
): Promise<{ paidIdr: number; becamePaid: boolean }> {
  if (invoice.status !== 'SENT') {
    throw new BillingDataError('Pembayaran hanya dapat dicatat untuk invoice berstatus Terkirim.')
  }
  const { paidIdr: recordedIdr } = paymentTotals(
    invoice.amount_idr,
    await listInvoicePayments(client, invoice.id)
  )
  if (recordedIdr + payment.amountIdr > invoice.amount_idr) {
    throw new BillingDataError(
      `Jumlah melebihi sisa tagihan — sisa ${remainingMessage(recordedIdr, invoice.amount_idr)}.`
    )
  }
  const { error } = await client.from('invoice_payments').insert({
    invoice_id: invoice.id,
    amount_idr: payment.amountIdr,
    paid_on: payment.paidOn,
    method: payment.method,
    note: payment.note,
    recorded_by: recordedBy,
  })
  if (error) throw new BillingDataError(paymentErrorMessage(error))

  const { paidIdr } = paymentTotals(invoice.amount_idr, await listInvoicePayments(client, invoice.id))
  if (paidIdr >= invoice.amount_idr) {
    await transitionInvoice(client, invoice.id, 'SENT', 'PAID', recordedBy)
    return { paidIdr, becamePaid: true }
  }
  return { paidIdr, becamePaid: false }
}

function remainingMessage(paidIdr: number, amountIdr: number): string {
  return `Rp${(amountIdr - paidIdr).toLocaleString('id-ID')}`
}

/* The migration-11 trigger raises 23514 'payment_exceeds_balance' when a
   racing payment consumed the balance between our read and our insert —
   translate it so the admin sees a reason, not Postgres text. */
function paymentErrorMessage(error: { code?: string; message?: string }): string {
  if (error.code === '23514' && (error.message ?? '').includes('payment_exceeds_balance')) {
    return 'Jumlah melebihi sisa tagihan — pembayaran lain baru saja dicatat. Muat ulang halaman.'
  }
  return error.message ?? 'Pembayaran gagal dicatat.'
}

/* Correction path: remove a mis-recorded payment. On a PAID invoice the
   status reopens to SENT when the remaining total no longer covers the
   amount — the only PAID → SENT transition the allowlist permits. */
export async function deletePayment(
  client: QueryClient,
  paymentId: string,
  deletedBy: string
): Promise<{ invoiceId: string; reopened: boolean }> {
  const { data: paymentRow, error: fetchError } = await client
    .from('invoice_payments')
    .select('*')
    .eq('id', paymentId)
    .maybeSingle()
  if (fetchError) throw new BillingDataError(fetchError.message)
  const payment = (paymentRow as InvoicePayment | null) ?? null
  if (!payment) throw new BillingDataError('Pembayaran tidak ditemukan.')

  const invoice = await getInvoice(client, payment.invoice_id)
  if (!invoice) throw new BillingDataError('Invoice tidak ditemukan.')
  if (invoice.status !== 'SENT' && invoice.status !== 'PAID') {
    throw new BillingDataError('Pembayaran pada invoice ini tidak dapat dihapus.')
  }

  const { error } = await client.from('invoice_payments').delete().eq('id', paymentId)
  if (error) throw new BillingDataError(error.message)

  const { paidIdr } = paymentTotals(
    invoice.amount_idr,
    await listInvoicePayments(client, payment.invoice_id)
  )
  if (invoice.status === 'PAID' && paidIdr < invoice.amount_idr) {
    await transitionInvoice(client, invoice.id, 'PAID', 'SENT', deletedBy)
    return { invoiceId: invoice.id, reopened: true }
  }
  return { invoiceId: invoice.id, reopened: false }
}
