/* Pure helpers for the billing increment — no next/* or supabase imports so
   the module stays unit-testable under plain `node --test` (core.test.mjs
   imports this file directly, so every value import must be relative). */

import {
  INVOICE_STATUSES,
  PAYMENT_METHODS,
  type InvoiceDisplayStatus,
  type InvoiceStatus,
  type PaymentMethod,
} from '../../types/billing.ts'

export { INVOICE_STATUSES, PAYMENT_METHODS }
export type { InvoiceStatus, PaymentMethod }

export class BillingError extends Error {}

/* ------------------------------------------------------------------ money
   Amounts are stored as whole rupiah BIGINT. The admin form accepts the
   everyday "1.500.000" / "Rp 1.500.000" spellings but nothing fractional,
   negative or absurdly large — a parsing ambiguity must fail the form, not
   silently store the wrong amount. */

export const MAX_INVOICE_AMOUNT_IDR = 999_999_999_999
export const MAX_PAYMENT_AMOUNT_IDR = MAX_INVOICE_AMOUNT_IDR

const IDR_DOTTED = /^\d{1,3}(\.\d{3})+$/
const IDR_PLAIN = /^\d+$/

/* Returns the whole-rupiah amount, or null when the input is not a clean
   positive amount (empty, decimals, commas, letters, zero, negative, or past
   the sanity bound). */
export function parseIdrAmount(raw: string | null | undefined): number | null {
  if (raw == null) return null
  let s = raw.trim()
  if (s.length === 0 || s.length > 24) return null
  s = s.replace(/^rp\.?\s*/i, '').trim()
  let digits: string
  if (IDR_PLAIN.test(s)) {
    digits = s
  } else if (IDR_DOTTED.test(s)) {
    digits = s.replaceAll('.', '')
  } else {
    return null
  }
  const value = Number(digits)
  if (!Number.isSafeInteger(value)) return null
  if (value <= 0 || value > MAX_INVOICE_AMOUNT_IDR) return null
  return value
}

const idrFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
})

export function formatIdr(amount: number | null | undefined): string {
  if (amount == null || !Number.isFinite(amount)) return '—'
  return idrFormatter.format(amount)
}

/* ------------------------------------------------------------------- dates
   DATE columns round-trip as 'YYYY-MM-DD'. Date.parse is useless for
   validation ("2026-02-30" normalizes to March 2), so the check rebuilds the
   day and compares components — a date that is not a real calendar day is
   rejected. */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

export function isIsoDate(raw: string | null | undefined): boolean {
  if (!raw) return false
  const m = ISO_DATE.exec(raw.trim())
  if (!m) return false
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false
  // Round-trip through a real Date: Feb 30, Apr 31 etc. roll over.
  const dt = new Date(Date.UTC(y, mo - 1, d))
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === mo - 1 &&
    dt.getUTCDate() === d
  )
}

/* Billing dates are Indonesian business dates, not the server's: on Vercel
   the process runs UTC, so a server-local "today" rejects same-morning WIB
   payments and flips OVERDUE a day late. `now` is injectable for tests. */
const jakartaDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function todayIso(now: Date = new Date()): string {
  return jakartaDate.format(now)
}

/* A recorded payment may not be dated in the future — a typo'd date would
   misstate the ledger. `today` is injectable for tests. */
export function isValidPaidOnDate(raw: string, today: string): boolean {
  return isIsoDate(raw) && raw <= today
}

/* ------------------------------------------------------------------ status
   Stored statuses come from the CHECK constraint in
   08_billing_invoices.sql. OVERDUE is derived (SENT past its due date) and
   never persisted — the enforce_invoice_lifecycle trigger mirrors the
   transition allowlist below at the database layer. */

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  DRAFT: 'Draf',
  SENT: 'Terkirim',
  PAID: 'Lunas',
  VOID: 'Batal',
}

export const INVOICE_DISPLAY_STATUS_LABELS: Record<InvoiceDisplayStatus, string> = {
  ...INVOICE_STATUS_LABELS,
  OVERDUE: 'Lewat Jatuh Tempo',
}

const TRANSITIONS: Record<InvoiceStatus, readonly InvoiceStatus[]> = {
  DRAFT: ['SENT', 'VOID'],
  SENT: ['PAID', 'VOID'],
  PAID: ['SENT'],
  VOID: [],
}

export function canTransitionInvoice(from: InvoiceStatus, to: InvoiceStatus): boolean {
  return (TRANSITIONS[from] ?? []).includes(to)
}

export function allowedInvoiceTransitions(from: InvoiceStatus): readonly InvoiceStatus[] {
  return TRANSITIONS[from] ?? []
}

export function isInvoiceStatus(value: string): value is InvoiceStatus {
  return (INVOICE_STATUSES as readonly string[]).includes(value)
}

export function isPaymentMethod(value: string): value is PaymentMethod {
  return (PAYMENT_METHODS as readonly string[]).includes(value)
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: 'Tunai',
  TRANSFER: 'Transfer',
  OTHER: 'Lainnya',
}

/* 'OVERDUE' is a display state only: a SENT invoice whose due_date is in the
   past. `today` is an ISO date string (YYYY-MM-DD) — plain string compare
   works because the format sorts chronologically. */
export function invoiceDisplayStatus(
  status: InvoiceStatus,
  dueDate: string,
  today: string
): InvoiceDisplayStatus {
  if (status === 'SENT' && isIsoDate(dueDate) && isIsoDate(today) && dueDate < today) {
    return 'OVERDUE'
  }
  return status
}

/* Parent-facing copy — what a linked parent should understand, not admin
   shorthand. DRAFT never reaches parents (policy + app filter both hide it). */
export const INVOICE_PARENT_STATUS_COPY: Record<
  InvoiceDisplayStatus,
  { label: string; explanation: string }
> = {
  DRAFT: { label: 'Draf', explanation: '' },
  SENT: {
    label: 'Menunggu Pembayaran',
    explanation: 'Tagihan ini sudah diterbitkan. Silakan selesaikan pembayaran sebelum tanggal jatuh tempo.',
  },
  OVERDUE: {
    label: 'Lewat Jatuh Tempo',
    explanation: 'Tanggal jatuh tempo tagihan ini sudah lewat. Silakan hubungi sekolah untuk penyelesaian.',
  },
  PAID: {
    label: 'Lunas',
    explanation: 'Tagihan ini sudah lunas. Terima kasih.',
  },
  VOID: {
    label: 'Dibatalkan',
    explanation: 'Tagihan ini dibatalkan oleh sekolah dan tidak perlu dibayar.',
  },
}

export function parentInvoiceStatusCopy(status: InvoiceDisplayStatus): {
  label: string
  explanation: string
} {
  return INVOICE_PARENT_STATUS_COPY[status] ?? { label: status, explanation: '' }
}

/* -------------------------------------------------------------- identifiers
   Invoice numbers look like INV-2026-XXXXXX — same unambiguous alphabet and
   retry-on-unique-violation flow as registration numbers in
   src/app/api/ppdb/route.ts. */
export const INVOICE_NUMBER_PATTERN = /^INV-\d{4}-[A-Z0-9]{6}$/

const INVOICE_NUMBER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function generateInvoiceNumber(now: Date = new Date()): string {
  const bytes = new Uint8Array(6)
  crypto.getRandomValues(bytes)
  let suffix = ''
  for (const byte of bytes) {
    suffix += INVOICE_NUMBER_ALPHABET[byte % INVOICE_NUMBER_ALPHABET.length]
  }
  return `INV-${now.getFullYear()}-${suffix}`
}

/* ----------------------------------------------------------- form plumbing
   Length caps so a pasted essay cannot blow up a column or the page. */

export const INVOICE_TITLE_MAX = 120
export const INVOICE_DESCRIPTION_MAX = 500
export const PAYMENT_NOTE_MAX = 200

export function normalizeInvoiceText(raw: string | null | undefined, max: number): string {
  return (raw ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
}

/* Total recorded payments and the open balance — used by both the admin
   detail page and the auto-PAID transition. */
export function paymentTotals(
  amountIdr: number,
  payments: ReadonlyArray<{ amount_idr: number }>
): { paidIdr: number; remainingIdr: number } {
  const paidIdr = payments.reduce((sum, p) => sum + p.amount_idr, 0)
  return { paidIdr, remainingIdr: Math.max(0, amountIdr - paidIdr) }
}
