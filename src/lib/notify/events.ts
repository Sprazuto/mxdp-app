/* Operational event notifications — pure builders and idempotency-key
   helpers (no next/*, supabase or Resend imports) so every decision stays
   unit-testable under `node --test`, same contract as lib/admin/notify.ts.
   The dedupe/budget checks and the Resend send itself live in ./send.ts.

   Event families wired today:
     - invoice     → parent email on every status change (SENT/PAID/VOID)
     - attendance  → parent email on each recorded status (save intent)
     - content     → admin ops mailbox on Sanity publish webhooks

   Idempotency model: every event maps to ONE deterministic dedupe key that
   is consumed through the Postgres fixed-window counter in
   lib/rate-limit.ts (limit=1 inside `dedupeWindowMs`), so webhook retries,
   double submits and re-saves of an identical state can never email twice. */
import { formatIdr } from '../billing/core.ts'
import {
  ATTENDANCE_SESSION_LABELS,
  ATTENDANCE_STATUS_LABELS,
} from '../admin/format.ts'

/* Daily ceiling shared by ALL operational sends — deliberately well under
   Resend Free's 100/day so user-initiated transactional mail (contact,
   PPDB, admin-triggered status updates) keeps headroom. Consumed only
   after the per-event dedupe key passes. */
export const OPS_EMAIL_DAILY_BUDGET = 40
export const OPS_BUDGET_KEY = 'ops-email-budget'
export const OPS_BUDGET_WINDOW_MS = 24 * 60 * 60 * 1000

/* Dedupe windows: an invoice transition or an attendance (date, session,
   status) fact can only recur far beyond these horizons, so the windows
   only need to cover retry/duplicate-submit horizons. Content publishes
   aggregate hourly — Sanity fires one webhook per mutation, so a burst of
   Studio edits collapses into at most one ops email per type per hour. */
export const INVOICE_NOTIFY_WINDOW_MS = 30 * 24 * 60 * 60 * 1000
export const ATTENDANCE_NOTIFY_WINDOW_MS = 30 * 24 * 60 * 60 * 1000
export const CONTENT_NOTIFY_WINDOW_MS = 60 * 60 * 1000

export function invoiceNotifyKey(invoiceId: string, to: string): string {
  return `ops:invoice:${invoiceId.trim()}:to-${to.trim().toUpperCase()}`
}

export function attendanceNotifyKey(
  registrationId: string,
  date: string,
  session: string,
  status: string
): string {
  return `ops:attendance:${registrationId.trim()}:${date.trim()}:${session.trim()}:${status.trim()}`
}

export function contentNotifyKey(docType: string): string {
  return `ops:content:${docType.trim() || 'unknown'}`
}

/* Email is only "possible" when Resend is fully configured AND at least one
   recipient address exists — same gate semantics as canEmailParent, but the
   recipient may be a list (admin ops mailboxes). */
export function canSendOpsEmail(
  env: Record<string, string | undefined>,
  to: string | Array<string | null | undefined> | null | undefined
): boolean {
  if (!env.RESEND_API_KEY || !env.RESEND_FROM_EMAIL) return false
  return normalizeRecipients(to).length > 0
}

export function normalizeRecipients(
  to: string | Array<string | null | undefined> | null | undefined
): string[] {
  const list = Array.isArray(to) ? to : [to]
  const seen = new Set<string>()
  for (const addr of list) {
    const trimmed = addr?.trim()
    if (trimmed) seen.add(trimmed)
  }
  return [...seen]
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export interface OpsEmail {
  subject: string
  html: string
}

interface ShellRow {
  label: string
  value: string
}

/* Same visual shell as the PPDB/status templates (gradient header, gray
   card body, site-name footer) so operational mail reads as one system. */
function opsEmailShell(
  siteName: string,
  heading: string,
  subheading: string,
  greeting: string,
  rows: ShellRow[],
  footnote: string
): string {
  const rowsHtml = rows
    .map(
      (row) => `
          <tr>
            <td style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-weight: 600; color: #374151; width: 35%;">${escapeHtml(row.label)}</td>
            <td style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; color: #1f2937;">${row.value}</td>
          </tr>`
    )
    .join('')
  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1f2937; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="background: linear-gradient(135deg, #0d9488 0%, #0891b2 100%); padding: 30px; border-radius: 12px 12px 0 0; text-align: center;">
          <h1 style="color: white; margin: 0; font-size: 24px;">${escapeHtml(heading)}</h1>
          <p style="color: rgba(255,255,255,0.9); margin: 8px 0 0;">${escapeHtml(subheading)}</p>
        </div>
        <div style="background: #f9fafb; padding: 30px; border-radius: 0 0 12px 12px; border: 1px solid #e5e7eb; border-top: none;">
          <p style="font-size: 16px; margin-bottom: 20px;">${escapeHtml(greeting)}</p>
          <table style="width: 100%; border-collapse: collapse; background: white; border-radius: 8px; border: 1px solid #e5e7eb; padding: 8px 20px; display: block;">
            ${rowsHtml}
          </table>
          <p style="font-size: 14px; color: #6b7280; margin-top: 24px;">${escapeHtml(footnote)}</p>
          <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 24px 0;">
          <p style="font-size: 12px; color: #9ca3af; margin: 0; text-align: center;">${escapeHtml(siteName)}</p>
        </div>
      </body>
    </html>
  `
}

/* ------------------------------------------------------------------ invoice
   Parent-facing billing events. The invoice status itself is the committed
   fact; only forward transitions that reach a parent-meaningful state are
   mailed (DRAFT stays silent, PAID→SENT reopens are corrections — the
   to-SENT dedupe key was already consumed by the original publish so they
   suppress themselves). */
export type InvoiceNotifyEvent = 'SENT' | 'PAID' | 'VOID'

export interface InvoiceEmailContext {
  invoiceNumber: string
  title: string
  amountIdr: number
  dueDate: string
  parentName: string
  childName: string
  registrationNumber: string
}

const INVOICE_EVENT_COPY: Record<
  InvoiceNotifyEvent,
  { heading: string; lead: string; footnote: string }
> = {
  SENT: {
    heading: 'Tagihan Baru',
    lead: 'Tagihan baru telah diterbitkan',
    footnote:
      'Silakan cek dasbor orang tua untuk detail tagihan dan riwayat pembayaran. Bila ada pertanyaan, balas email ini atau hubungi kami melalui WhatsApp.',
  },
  PAID: {
    heading: 'Pembayaran Diterima',
    lead: 'Pembayaran telah kami terima dan tagihan ini kini lunas',
    footnote:
      'Terima kasih atas pembayaran Anda. Silakan cek dasbor orang tua untuk riwayat pembayaran lengkap.',
  },
  VOID: {
    heading: 'Tagihan Dibatalkan',
    lead: 'Tagihan berikut telah dibatalkan',
    footnote:
      'Bila Anda merasa ini keliru atau ada pertanyaan, silakan balas email ini atau hubungi kami melalui WhatsApp.',
  },
}

export function buildInvoiceEmail(
  siteName: string,
  ctx: InvoiceEmailContext,
  event: InvoiceNotifyEvent
): OpsEmail {
  const copy = INVOICE_EVENT_COPY[event]
  const subject =
    event === 'PAID'
      ? `Pembayaran Diterima: ${ctx.invoiceNumber} — Lunas`
      : event === 'VOID'
        ? `Tagihan Dibatalkan: ${ctx.invoiceNumber}`
        : `Tagihan Baru: ${ctx.title} (${ctx.invoiceNumber})`
  const rows: ShellRow[] = [
    { label: 'No. Invoice', value: escapeHtml(ctx.invoiceNumber) },
    { label: 'Tagihan', value: escapeHtml(ctx.title) },
    { label: 'Jumlah', value: escapeHtml(formatIdr(ctx.amountIdr)) },
    { label: 'Jatuh Tempo', value: escapeHtml(ctx.dueDate) },
    { label: 'Anak', value: escapeHtml(ctx.childName) },
    { label: 'No. Pendaftaran', value: escapeHtml(ctx.registrationNumber) },
  ]
  const html = opsEmailShell(
    siteName,
    copy.heading,
    `${ctx.invoiceNumber} — ${siteName}`,
    `Halo ${ctx.parentName}, ${copy.lead} untuk ${ctx.childName} di ${siteName}:`,
    rows,
    copy.footnote
  )
  return { subject, html }
}

/* --------------------------------------------------------------- attendance
   One parent email per recorded (date, session, status) fact — re-saving an
   identical entry is a no-op, while a status correction produces a NEW fact
   and therefore a new (again idempotent) notification. */
export interface AttendanceEmailContext {
  parentName: string
  childName: string
  registrationNumber: string
  date: string
  session: string
  status: string
  notes?: string | null
}

export function buildAttendanceEmail(
  siteName: string,
  ctx: AttendanceEmailContext
): OpsEmail {
  const statusLabel = ATTENDANCE_STATUS_LABELS[ctx.status as keyof typeof ATTENDANCE_STATUS_LABELS] ?? ctx.status
  const sessionLabel = ATTENDANCE_SESSION_LABELS[ctx.session as keyof typeof ATTENDANCE_SESSION_LABELS] ?? ctx.session
  const rows: ShellRow[] = [
    { label: 'Tanggal', value: escapeHtml(ctx.date) },
    { label: 'Sesi', value: escapeHtml(sessionLabel) },
    { label: 'Status', value: escapeHtml(statusLabel) },
    { label: 'No. Pendaftaran', value: escapeHtml(ctx.registrationNumber) },
  ]
  if (ctx.notes?.trim()) {
    rows.push({ label: 'Catatan', value: escapeHtml(ctx.notes.trim()) })
  }
  const html = opsEmailShell(
    siteName,
    'Catatan Kehadiran',
    `${ctx.childName} — ${statusLabel}`,
    `Halo ${ctx.parentName}, kehadiran ${ctx.childName} di ${siteName} tercatat:`,
    rows,
    'Silakan cek dasbor orang tua untuk riwayat kehadiran lengkap. Bila ada pertanyaan, balas email ini atau hubungi kami melalui WhatsApp.'
  )
  return {
    subject: `Kehadiran ${ctx.childName}: ${statusLabel} — ${ctx.date} (${sessionLabel})`,
    html,
  }
}

/* ------------------------------------------------------------------ content
   Sanity publish webhooks fan out to the ops mailbox so admins know public
   content changed even when they were not the editor. Hourly aggregation
   per document type (see CONTENT_NOTIFY_WINDOW_MS) keeps bulk Studio edits
   from flooding the inbox and the Resend daily cap. */
export interface ContentEmailContext {
  docType: string
  tags: string[]
  at: string
}

export function buildContentEmail(siteName: string, ctx: ContentEmailContext): OpsEmail {
  const rows: ShellRow[] = [
    { label: 'Tipe Dokumen', value: escapeHtml(ctx.docType) },
    { label: 'Cache Tag', value: escapeHtml(ctx.tags.join(', ')) },
    { label: 'Waktu', value: escapeHtml(ctx.at) },
  ]
  const html = opsEmailShell(
    siteName,
    'Konten Situs Diperbarui',
    `Webhook Sanity — ${ctx.docType}`,
    `Halo tim ${siteName}, konten publik baru saja diperbarui melalui Studio/CMS:`,
    rows,
    'Email ini dirangkum per tipe dokumen per jam — beberapa perubahan berurutan hanya memicu satu pemberitahuan.'
  )
  return {
    subject: `[Admin] Konten diperbarui: ${ctx.docType}`,
    html,
  }
}
