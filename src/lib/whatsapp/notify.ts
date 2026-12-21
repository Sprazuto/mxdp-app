/* WhatsApp deep-link helpers for admin-initiated parent notifications —
   pure (no next/* or supabase imports) so the module stays unit-testable
   under `node --test`. Nothing here sends anything: the functions only
   build the wa.me URL an admin chooses to open. This is the canonical
   number normalization — older helpers in lib/admin delegate to it. */

export function normalizeWaNumber(phone: string | null | undefined): string {
  let digits = (phone ?? '').replace(/\D/g, '')
  /* Submissions are Indonesian: a leading 0 is the domestic trunk prefix,
     and a bare 8xx is the same mobile number without it — both map to 62. */
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`
  else if (digits.startsWith('8')) digits = `62${digits}`
  return digits
}

/* wa.me with the message body URL-encoded. An empty/invalid number still
   returns a string for backward compatibility with waHref callers — new
   call sites should gate on normalizeWaNumber() so no dead link renders. */
export function waChatHref(phone: string | null | undefined, message?: string): string {
  const base = `https://wa.me/${normalizeWaNumber(phone)}`
  return message ? `${base}?text=${encodeURIComponent(message)}` : base
}

export function hasWaNumber(phone: string | null | undefined): boolean {
  return normalizeWaNumber(phone).length > 0
}

/* ----------------------------------------------------- message templates
   White-label: callers pass the resolved SITE/CMS school name — the string
   "MXDP" must never reach a parent's phone. Amounts and dates arrive
   preformatted (formatIdr / formatDate) so the copy stays presentation-only. */

export interface InvoiceReminderInput {
  siteName: string
  parentName: string
  childName: string
  invoiceNumber: string
  amountDueIdr: string
  dueDateLabel: string
  invoiceUrl: string
  /* true when the stored status is SENT but the due date has passed. */
  overdue: boolean
}

export function buildInvoiceReminderMessage(input: InvoiceReminderInput): string {
  const timing = input.overdue
    ? `sudah melewati jatuh tempo (${input.dueDateLabel})`
    : `jatuh tempo pada ${input.dueDateLabel}`
  return (
    `Halo ${input.parentName}, kami dari ${input.siteName}. Tagihan ` +
    `${input.invoiceNumber} untuk ananda ${input.childName} sebesar ` +
    `${input.amountDueIdr} ${timing}. Rincian tagihan: ${input.invoiceUrl} ` +
    `Terima kasih.`
  )
}

export interface InvoiceReceiptInput {
  siteName: string
  parentName: string
  childName: string
  invoiceNumber: string
  amountIdr: string
  invoiceUrl: string
}

export function buildInvoiceReceiptMessage(input: InvoiceReceiptInput): string {
  return (
    `Halo ${input.parentName}, terima kasih! Pembayaran tagihan ` +
    `${input.invoiceNumber} untuk ananda ${input.childName} sebesar ` +
    `${input.amountIdr} telah kami terima — tagihan dinyatakan lunas. ` +
    `Tanda terima: ${input.invoiceUrl} Salam hangat, ${input.siteName}.`
  )
}

export interface ActivityNotifyInput {
  siteName: string
  parentName: string
  childName: string
  activityTitle: string
  dashboardUrl: string
}

export function buildActivityMessage(input: ActivityNotifyInput): string {
  return (
    `Halo ${input.parentName}, ada kabar kegiatan baru untuk ananda ` +
    `${input.childName} di ${input.siteName}: "${input.activityTitle}". ` +
    `Selengkapnya di dasbor orang tua: ${input.dashboardUrl}`
  )
}

export interface InvoiceVoidInput {
  siteName: string
  parentName: string
  childName: string
  invoiceNumber: string
}

export function buildInvoiceVoidMessage(input: InvoiceVoidInput): string {
  return (
    `Halo ${input.parentName}, kami dari ${input.siteName}. Tagihan ` +
    `${input.invoiceNumber} untuk ananda ${input.childName} telah kami ` +
    `batalkan. Bila ini keliru atau ada pertanyaan, silakan balas pesan ` +
    `ini. Terima kasih.`
  )
}

export interface AttendanceNotifyInput {
  siteName: string
  parentName: string
  childName: string
  dateLabel: string
  sessionLabel: string
  statusLabel: string
  notes?: string | null
}

export function buildAttendanceMessage(input: AttendanceNotifyInput): string {
  const notes = input.notes?.trim()
  return (
    `Halo ${input.parentName}, kehadiran ananda ${input.childName} di ` +
    `${input.siteName} pada ${input.dateLabel} (${input.sessionLabel}) ` +
    `tercatat: ${input.statusLabel}.${notes ? ` Catatan: ${notes}.` : ''}`
  )
}

/* ------------------------------------------- admin follow-up templates
   "Hubungi via WA" on lead/registration surfaces — the admin opens the
   deep link and edits freely before sending; the prefill only carries
   the parent's context (name, child, reference) so nothing has to be
   retyped. */
export interface FollowUpInput {
  siteName: string
  parentName: string
  childName?: string | null
  childAge?: string | null
}

export function buildInquiryFollowUpMessage(input: FollowUpInput): string {
  const child = input.childName?.trim()
  const age = input.childAge?.trim()
  const subject = child
    ? `tentang permintaan kunjungan untuk ananda ${child}${age ? ` (${age})` : ''}`
    : 'tentang permintaan kunjungan Anda'
  return (
    `Halo ${input.parentName}, kami dari ${input.siteName} menindaklanjuti ` +
    `${subject}. Apakah ada yang bisa kami bantu?`
  )
}

export interface RegistrationFollowUpInput extends FollowUpInput {
  registrationNumber: string
}

export function buildRegistrationFollowUpMessage(
  input: RegistrationFollowUpInput
): string {
  const child = input.childName?.trim()
  const subject = child ? ` untuk ananda ${child}` : ''
  return (
    `Halo ${input.parentName}, kami dari ${input.siteName} menindaklanjuti ` +
    `pendaftaran ${input.registrationNumber}${subject}. Apakah ada yang ` +
    `bisa kami bantu?`
  )
}
