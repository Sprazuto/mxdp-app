/* Status-change notification helpers — pure (no next/*, supabase or Resend
   imports) so the decision logic stays unit-testable under `node --test`.
   The Resend send itself lives in the server action. */
import { waHref } from './access.ts'

export type NotifyRecordKind = 'inquiry' | 'registration'

export interface NotifyTarget {
  kind: NotifyRecordKind
  /* Registration number for registrations, the parent's own context for
     inquiries (they have no reference number). */
  ref: string
  parentName: string
  email: string | null
  phone: string
}

/* Email is only "possible" when Resend is fully configured AND the record
   carries a parent email — the checkbox and the send decision both read
   this so the UI can never claim a send that could not happen. */
export function canEmailParent(
  env: Record<string, string | undefined>,
  email: string | null | undefined
): boolean {
  return Boolean(env.RESEND_API_KEY && env.RESEND_FROM_EMAIL && email?.trim())
}

const STATUS_EXPLANATIONS: Record<string, string> = {
  NEW: 'Permintaan Anda telah kami terima dan akan segera kami tindaklanjuti.',
  CONTACTED: 'Tim kami telah menghubungi Anda terkait permintaan ini.',
  SCHEDULED: 'Kunjungan Anda telah kami jadwalkan. Kami menantikan kedatangan Anda.',
  VISITED: 'Terima kasih telah berkunjung ke sekolah kami.',
  CLOSED: 'Proses tindak lanjut untuk permintaan Anda telah selesai.',
  PENDING: 'Pendaftaran Anda telah kami terima dan sedang menunggu verifikasi.',
  VERIFIED: 'Data pendaftaran Anda telah terverifikasi oleh tim kami.',
  ACCEPTED: 'Selamat! Pendaftaran anak Anda telah diterima.',
  REJECTED: 'Mohon maaf, pendaftaran anak Anda belum dapat kami terima pada periode ini.',
}

export function statusExplanation(status: string): string {
  return STATUS_EXPLANATIONS[status] ?? 'Silakan hubungi kami bila ada pertanyaan.'
}

function subjectFor(target: NotifyTarget): string {
  return target.kind === 'registration'
    ? `pendaftaran PPDB ${target.ref}`
    : 'permintaan kunjungan Anda'
}

/* WhatsApp deep link: wa.me with the 0 trunk prefix normalized to 62 and the
   message body URL-encoded — sent to the admin, never auto-sent. */
export function waMessageHref(phone: string, message: string): string {
  return `${waHref(phone)}?text=${encodeURIComponent(message)}`
}

export function buildStatusMessage(
  siteName: string,
  target: NotifyTarget,
  statusLabel: string,
  status: string
): string {
  return (
    `Halo ${target.parentName}, status ${subjectFor(target)} di ${siteName} ` +
    `saat ini adalah: ${statusLabel}. ${statusExplanation(status)}`
  )
}

export function buildStatusEmailSubject(
  target: NotifyTarget,
  statusLabel: string
): string {
  return `Pembaruan Status ${target.kind === 'registration' ? 'Pendaftaran PPDB' : 'Kunjungan'}: ${statusLabel}`
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/* Simple HTML consistent with the PPDB templates in src/app/api/ppdb/route.ts:
   gradient header, gray card body, footer with the site name. */
export function buildStatusEmailHtml(
  siteName: string,
  target: NotifyTarget,
  statusLabel: string,
  status: string
): string {
  const subject = escapeHtml(subjectFor(target))
  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1f2937; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="background: linear-gradient(135deg, #0d9488 0%, #0891b2 100%); padding: 30px; border-radius: 12px 12px 0 0; text-align: center;">
          <h1 style="color: white; margin: 0; font-size: 24px;">Pembaruan Status</h1>
          <p style="color: rgba(255,255,255,0.9); margin: 8px 0 0;">${subject}</p>
        </div>
        <div style="background: #f9fafb; padding: 30px; border-radius: 0 0 12px 12px; border: 1px solid #e5e7eb; border-top: none;">
          <p style="font-size: 16px; margin-bottom: 20px;">Halo <strong>${escapeHtml(target.parentName)}</strong>,</p>
          <p style="margin-bottom: 20px;">Status ${subject} di ${escapeHtml(siteName)} saat ini adalah:</p>
          <div style="background: white; padding: 20px; border-radius: 8px; border: 1px solid #e5e7eb; margin: 20px 0; text-align: center;">
            <p style="margin: 0 0 8px; font-size: 22px; font-weight: 700; color: #0d9488;">${escapeHtml(statusLabel)}</p>
            <p style="margin: 0; font-size: 14px; color: #374151;">${escapeHtml(statusExplanation(status))}</p>
          </div>
          <p style="font-size: 14px; color: #6b7280; margin-top: 24px;">Bila ada pertanyaan, silakan balas email ini atau hubungi kami melalui WhatsApp.</p>
          <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 24px 0;">
          <p style="font-size: 12px; color: #9ca3af; margin: 0; text-align: center;">${escapeHtml(siteName)}</p>
        </div>
      </body>
    </html>
  `
}
