/* Finance recap-export data layer — invoices + payments. Injected client
   like lib/billing/data.ts: callers run the service-role client after their
   role gate (requireAdmin for /admin/export, requireStaffRole leaders for
   /staf/export) — staff RLS grants parents-only invoice reads, so the
   leader gate is the authorization boundary for this surface. */
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  INVOICE_DISPLAY_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  invoiceDisplayStatus,
} from '../billing/core.ts'
import { formatDate } from '../admin/format.ts'
import type { Invoice, InvoicePayment, PaymentMethod } from '../../types/billing.ts'
import { ExportDataError, type ReportSection } from './core.ts'

type QueryClient = Pick<SupabaseClient, 'from'>

/* Bounded like the attendance exports — a school's annual invoice volume
   stays far below this. */
export const EXPORT_INVOICE_LIMIT = 5_000

interface InvoiceLabels {
  registration_number: string
  child_full_name: string
}

/* registration_id → display labels for both tables. */
async function registrationLabels(
  client: QueryClient,
  registrationIds: string[]
): Promise<Map<string, InvoiceLabels>> {
  const labels = new Map<string, InvoiceLabels>()
  if (registrationIds.length === 0) return labels
  const { data, error } = await client
    .from('registrations')
    .select('id, registration_number, child_full_name')
    .in('id', registrationIds)
  if (error) throw new ExportDataError(error.message)
  for (const row of data ?? []) {
    const r = row as { id: string } & InvoiceLabels
    labels.set(r.id, {
      registration_number: r.registration_number,
      child_full_name: r.child_full_name,
    })
  }
  return labels
}

/* Invoices whose due_date falls inside the range — "tagihan periode" for
   the recap (created_at spans drafts never sent; due_date is the business
   date the school reports on). */
export async function listInvoicesDueInRange(
  client: QueryClient,
  range: { from: string; to: string }
): Promise<Invoice[]> {
  const { data, error } = await client
    .from('invoices')
    .select(
      'id, created_at, invoice_number, registration_id, title, amount_idr, due_date, status'
    )
    .gte('due_date', range.from)
    .lte('due_date', range.to)
    .order('due_date', { ascending: true })
    .limit(EXPORT_INVOICE_LIMIT)
  if (error) throw new ExportDataError(error.message)
  return (data ?? []) as Invoice[]
}

/* Payments received inside the range — the cash-in side of the recap. */
export async function listPaymentsInRange(
  client: QueryClient,
  range: { from: string; to: string }
): Promise<InvoicePayment[]> {
  const { data, error } = await client
    .from('invoice_payments')
    .select('id, invoice_id, amount_idr, paid_on, method, note')
    .gte('paid_on', range.from)
    .lte('paid_on', range.to)
    .order('paid_on', { ascending: true })
    .limit(EXPORT_INVOICE_LIMIT)
  if (error) throw new ExportDataError(error.message)
  return (data ?? []) as InvoicePayment[]
}

/* invoice_id → invoice_number (+registration_id) for the payment rows. */
async function invoiceLabels(
  client: QueryClient,
  invoiceIds: string[]
): Promise<Map<string, { invoice_number: string; registration_id: string }>> {
  const labels = new Map<string, { invoice_number: string; registration_id: string }>()
  if (invoiceIds.length === 0) return labels
  const { data, error } = await client
    .from('invoices')
    .select('id, invoice_number, registration_id')
    .in('id', invoiceIds)
  if (error) throw new ExportDataError(error.message)
  for (const row of data ?? []) {
    const r = row as { id: string; invoice_number: string; registration_id: string }
    labels.set(r.id, {
      invoice_number: r.invoice_number,
      registration_id: r.registration_id,
    })
  }
  return labels
}

/* All recorded payments for the listed invoices — not range-filtered: the
   Terbayar/Sisa columns must show the invoice's true open balance, and a
   payment recorded before the range still reduces it. */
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
  if (error) throw new ExportDataError(error.message)
  for (const row of data ?? []) {
    const p = row as { invoice_id: string; amount_idr: number }
    totals.set(p.invoice_id, (totals.get(p.invoice_id) ?? 0) + p.amount_idr)
  }
  return totals
}

export interface FinanceReport {
  sections: ReportSection[]
  invoiceCount: number
  paymentCount: number
  totalIdr: number
  paidIdr: number
  receivedIdr: number
}

/* Assembles both recap tables: invoices due in range (with true balances +
   a TOTAL row) and payments received in range (with a TOTAL row). */
export async function buildFinanceReport(
  client: QueryClient,
  range: { from: string; to: string },
  today: string
): Promise<FinanceReport> {
  const [invoices, payments] = await Promise.all([
    listInvoicesDueInRange(client, range),
    listPaymentsInRange(client, range),
  ])
  /* Payments can belong to invoices outside the due-date range — fetch
     just enough of those invoices to label the payment rows. */
  const inRange = new Map(invoices.map((i) => [i.id, i]))
  const extraInvoiceIds = [...new Set(payments.map((p) => p.invoice_id))].filter(
    (id) => !inRange.has(id)
  )
  const invoiceById = await invoiceLabels(client, extraInvoiceIds)
  const invoiceFor = (id: string) => inRange.get(id) ?? invoiceById.get(id) ?? null

  const registrationIds = new Set(invoices.map((i) => i.registration_id))
  for (const p of payments) {
    const inv = invoiceFor(p.invoice_id)
    if (inv) registrationIds.add(inv.registration_id)
  }
  const [labels, paid] = await Promise.all([
    registrationLabels(client, [...registrationIds]),
    paidTotals(client, invoices.map((i) => i.id)),
  ])

  let totalIdr = 0
  let paidIdr = 0
  const invoiceRows: (string | number)[][] = invoices.map((inv) => {
    const label = labels.get(inv.registration_id)
    const paidFor = paid.get(inv.id) ?? 0
    totalIdr += inv.amount_idr
    paidIdr += Math.min(paidFor, inv.amount_idr)
    const display = invoiceDisplayStatus(inv.status, inv.due_date, today)
    return [
      inv.invoice_number,
      formatDate(inv.due_date),
      label?.registration_number ?? '—',
      label?.child_full_name ?? '—',
      inv.title,
      inv.amount_idr,
      paidFor,
      Math.max(0, inv.amount_idr - paidFor),
      INVOICE_DISPLAY_STATUS_LABELS[display],
    ]
  })
  invoiceRows.push([
    'TOTAL',
    '',
    '',
    '',
    '',
    totalIdr,
    paidIdr,
    Math.max(0, totalIdr - paidIdr),
    '',
  ])

  let receivedIdr = 0
  const paymentRows: (string | number | null)[][] = payments.map((p) => {
    const inv = invoiceFor(p.invoice_id)
    const label = inv ? labels.get(inv.registration_id) : undefined
    receivedIdr += p.amount_idr
    return [
      formatDate(p.paid_on),
      inv?.invoice_number ?? '—',
      label?.registration_number ?? '—',
      label?.child_full_name ?? '—',
      PAYMENT_METHOD_LABELS[p.method as PaymentMethod] ?? p.method,
      p.amount_idr,
      p.note,
    ]
  })
  paymentRows.push(['TOTAL', '', '', '', '', receivedIdr, ''])

  return {
    sections: [
      {
        heading: 'INVOICE',
        headers: [
          'No. Invoice',
          'Jatuh Tempo',
          'No. Registrasi',
          'Nama Anak',
          'Judul',
          'Total (Rp)',
          'Terbayar (Rp)',
          'Sisa (Rp)',
          'Status',
        ],
        rows: invoiceRows,
      },
      {
        heading: 'PEMBAYARAN',
        headers: [
          'Tanggal Bayar',
          'No. Invoice',
          'No. Registrasi',
          'Nama Anak',
          'Metode',
          'Jumlah (Rp)',
          'Catatan',
        ],
        rows: paymentRows,
      },
    ],
    invoiceCount: invoices.length,
    paymentCount: payments.length,
    totalIdr,
    paidIdr,
    receivedIdr,
  }
}

export function financeSubtitle(range: { from: string; to: string }): string {
  return `Invoice jatuh tempo ${range.from} s.d. ${range.to} · Pembayaran diterima ${range.from} s.d. ${range.to}`
}
