'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { requireAdmin } from '@/lib/admin/auth'
import { isUuid } from '@/lib/admin/access'
import { getRegistration } from '@/lib/admin/data'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import { getSite } from '@/lib/site-server'
import {
  buildInvoiceEmail,
  INVOICE_NOTIFY_WINDOW_MS,
  invoiceNotifyKey,
  type InvoiceNotifyEvent,
} from '@/lib/notify/events'
import { sendOperationalEmail } from '@/lib/notify/send'
import {
  canSendWhatsapp,
  sendOperationalWhatsapp,
} from '@/lib/whatsapp/gateway'
import {
  buildInvoiceReceiptMessage,
  buildInvoiceReminderMessage,
  buildInvoiceVoidMessage,
} from '@/lib/whatsapp/notify'
import { formatDate } from '@/lib/admin/format'
import type { Invoice, InvoiceStatus } from '@/types/billing'
import {
  formatIdr,
  INVOICE_DESCRIPTION_MAX,
  INVOICE_TITLE_MAX,
  isInvoiceStatus,
  isIsoDate,
  isPaymentMethod,
  isValidPaidOnDate,
  normalizeInvoiceText,
  parseIdrAmount,
  PAYMENT_NOTE_MAX,
  todayIso,
} from './core'
import {
  BillingDataError,
  createInvoice,
  deleteDraftInvoice,
  deletePayment,
  getInvoice,
  recordPayment,
  transitionInvoice,
  updateInvoiceDraft,
} from './data'

function billingError(e: unknown): string {
  return e instanceof BillingDataError ? e.message : 'Terjadi kesalahan. Coba lagi.'
}

export interface InvoiceFormState {
  ok: boolean
  error: string | null
}

interface ParsedInvoiceFields {
  registrationId: string
  title: string
  description: string | null
  amountIdr: number
  dueDate: string
}

/* Shared field validation for create + draft-edit — every value is checked
   here before it reaches PostgREST so malformed input becomes a form error,
   never a 500. */
function parseInvoiceFields(formData: FormData): ParsedInvoiceFields | { error: string } {
  const registrationId = String(formData.get('registrationId') ?? '').trim()
  const title = normalizeInvoiceText(formData.get('title') as string | null, INVOICE_TITLE_MAX)
  const description = normalizeInvoiceText(
    formData.get('description') as string | null,
    INVOICE_DESCRIPTION_MAX
  )
  const amountIdr = parseIdrAmount(String(formData.get('amount') ?? ''))
  const dueDate = String(formData.get('dueDate') ?? '').trim()

  if (!isUuid(registrationId)) return { error: 'Registrasi tidak valid.' }
  if (!title) return { error: 'Judul tagihan wajib diisi.' }
  if (amountIdr === null) {
    return { error: 'Jumlah tidak valid — isi angka rupiah tanpa desimal (mis. 1.500.000).' }
  }
  if (!isIsoDate(dueDate)) return { error: 'Tanggal jatuh tempo tidak valid.' }
  return { registrationId, title, description: description || null, amountIdr, dueDate }
}

/* New invoices start as DRAFT — nothing is visible to parents until an
   admin explicitly publishes via the status control. The admin must confirm
   the target registration exists (service-role read) before writing. */
export async function createInvoiceAction(
  _prev: InvoiceFormState,
  formData: FormData
): Promise<InvoiceFormState> {
  const admin = await requireAdmin()
  if (!isSupabaseConfigured()) return { ok: false, error: 'Layanan belum dikonfigurasi.' }
  const fields = parseInvoiceFields(formData)
  if ('error' in fields) return { ok: false, error: fields.error }

  const client = createServiceRoleClient()
  let invoice
  try {
    const registration = await getRegistration(client, fields.registrationId)
    if (!registration) return { ok: false, error: 'Registrasi tidak ditemukan.' }
    invoice = await createInvoice(client, { ...fields, createdBy: admin.id })
  } catch (e) {
    return { ok: false, error: billingError(e) }
  }
  revalidatePath('/admin/billing')
  revalidatePath(`/admin/registrations/${fields.registrationId}`)
  redirect(`/admin/billing/${invoice.id}`)
}

export async function updateInvoiceDraftAction(
  _prev: InvoiceFormState,
  formData: FormData
): Promise<InvoiceFormState> {
  await requireAdmin()
  if (!isSupabaseConfigured()) return { ok: false, error: 'Layanan belum dikonfigurasi.' }
  const invoiceId = String(formData.get('invoiceId') ?? '').trim()
  if (!isUuid(invoiceId)) return { ok: false, error: 'Invoice tidak valid.' }
  const fields = parseInvoiceFields(formData)
  if ('error' in fields) return { ok: false, error: fields.error }

  const client = createServiceRoleClient()
  try {
    await updateInvoiceDraft(client, invoiceId, fields)
  } catch (e) {
    return { ok: false, error: billingError(e) }
  }
  revalidatePath('/admin/billing')
  revalidatePath(`/admin/billing/${invoiceId}`)
  return { ok: true, error: null }
}

export interface BillingActionState {
  ok: boolean
  error: string | null
}

/* Parent-facing operational email for a committed invoice status change.
   The write already succeeded — notification failures only log, never
   change the action result. Idempotent per (invoice, target status):
   SENT→PAID and PAID→SENT share no dedupe key, but a PAID→SENT reopen
   cannot re-trigger the original "tagihan diterbitkan" mail because that
   key was consumed by the first publish. */
export async function notifyInvoiceEvent(
  client: ReturnType<typeof createServiceRoleClient>,
  invoice: Invoice,
  event: InvoiceNotifyEvent
): Promise<void> {
  try {
    const registration = await getRegistration(client, invoice.registration_id)
    if (!registration) {
      console.warn(
        `[billing] invoice ${invoice.invoice_number} ${event} notify skipped: registration gone`
      )
      return
    }
    const site = await getSite()
    const ctx = {
      invoiceNumber: invoice.invoice_number,
      title: invoice.title,
      amountIdr: invoice.amount_idr,
      dueDate: invoice.due_date,
      parentName: registration.parent_name,
      childName: registration.child_full_name,
      registrationNumber: registration.registration_number,
    }

    const email = registration.parent_email?.trim()
    if (!email) {
      console.warn(
        `[billing] invoice ${invoice.invoice_number} ${event} email skipped: no parent email`
      )
    } else {
      const built = buildInvoiceEmail(site.fullName, ctx, event)
      const outcome = await sendOperationalEmail({
        to: email,
        subject: built.subject,
        html: built.html,
        dedupeKey: invoiceNotifyKey(invoice.id, event),
        dedupeWindowMs: INVOICE_NOTIFY_WINDOW_MS,
      })
      if (outcome !== 'sent') {
        console.warn(
          `[billing] invoice ${invoice.invoice_number} ${event} email: ${outcome}`
        )
      }
    }

    /* Optional WhatsApp channel — OFF unless WA_GATEWAY_* env is configured.
       Namespaced dedupe keeps it independent from the email send above, and
       every failure mode only logs. */
    if (canSendWhatsapp(process.env, registration.parent_phone)) {
      const invoiceUrl = `${site.url}/dasbor/tagihan/${invoice.id}`
      const base = {
        siteName: site.fullName,
        parentName: registration.parent_name,
        childName: registration.child_full_name,
        invoiceNumber: invoice.invoice_number,
      }
      const message =
        event === 'PAID'
          ? buildInvoiceReceiptMessage({
              ...base,
              amountIdr: formatIdr(invoice.amount_idr),
              invoiceUrl,
            })
          : event === 'VOID'
            ? buildInvoiceVoidMessage(base)
            : buildInvoiceReminderMessage({
                ...base,
                amountDueIdr: formatIdr(invoice.amount_idr),
                dueDateLabel: formatDate(invoice.due_date),
                overdue: invoice.due_date < todayIso(),
                invoiceUrl,
              })
      const waOutcome = await sendOperationalWhatsapp({
        to: registration.parent_phone,
        message,
        dedupeKey: invoiceNotifyKey(invoice.id, event),
        dedupeWindowMs: INVOICE_NOTIFY_WINDOW_MS,
      })
      if (waOutcome !== 'sent') {
        console.warn(
          `[billing] invoice ${invoice.invoice_number} ${event} whatsapp: ${waOutcome}`
        )
      }
    }
  } catch (e) {
    console.error('[billing] invoice notification failed:', e)
  }
}

/* Forward-only status control — the transition allowlist is enforced in
   transitionInvoice (and mirrored by the lifecycle trigger), so a forged
   status value dies before PostgREST. */
export async function transitionInvoiceAction(
  invoiceId: string,
  to: string
): Promise<BillingActionState> {
  const admin = await requireAdmin()
  if (!isUuid(invoiceId) || !isInvoiceStatus(to)) {
    return { ok: false, error: 'Permintaan tidak valid.' }
  }
  const client = createServiceRoleClient()
  let invoice: Invoice
  try {
    const found = await getInvoice(client, invoiceId)
    if (!found) return { ok: false, error: 'Invoice tidak ditemukan.' }
    await transitionInvoice(client, invoiceId, found.status, to as InvoiceStatus, admin.id)
    invoice = found
  } catch (e) {
    return { ok: false, error: billingError(e) }
  }
  revalidatePath('/admin/billing')
  revalidatePath(`/admin/billing/${invoiceId}`)
  await notifyInvoiceEvent(client, invoice, to as InvoiceNotifyEvent)
  return { ok: true, error: null }
}

export interface PaymentFormState {
  ok: boolean
  error: string | null
  paidIdr: number | null
  becamePaid: boolean
}

/* Manual payment recording — the ONLY payment path. There is no gateway and
   no parent write: an admin records money that arrived offline (cash or a
   transfer they verified outside the app). */
export async function recordPaymentAction(
  _prev: PaymentFormState,
  formData: FormData
): Promise<PaymentFormState> {
  const admin = await requireAdmin()
  const fail = (error: string): PaymentFormState => ({
    ok: false,
    error,
    paidIdr: null,
    becamePaid: false,
  })
  if (!isSupabaseConfigured()) return fail('Layanan belum dikonfigurasi.')
  const invoiceId = String(formData.get('invoiceId') ?? '').trim()
  if (!isUuid(invoiceId)) return fail('Invoice tidak valid.')
  const amountIdr = parseIdrAmount(String(formData.get('amount') ?? ''))
  if (amountIdr === null) {
    return fail('Jumlah pembayaran tidak valid — isi angka rupiah tanpa desimal.')
  }
  const paidOn = String(formData.get('paidOn') ?? '').trim()
  if (!isValidPaidOnDate(paidOn, todayIso())) {
    return fail('Tanggal pembayaran tidak valid (tidak boleh di masa depan).')
  }
  const method = String(formData.get('method') ?? '').trim()
  if (!isPaymentMethod(method)) return fail('Metode pembayaran tidak dikenal.')
  const note = normalizeInvoiceText(formData.get('note') as string | null, PAYMENT_NOTE_MAX)

  const client = createServiceRoleClient()
  try {
    const invoice = await getInvoice(client, invoiceId)
    if (!invoice) return fail('Invoice tidak ditemukan.')
    const result = await recordPayment(client, invoice, {
      amountIdr,
      paidOn,
      method,
      note: note || null,
    }, admin.id)
    revalidatePath('/admin/billing')
    revalidatePath(`/admin/billing/${invoiceId}`)
    // The auto-close to PAID happens inside recordPayment (data layer), not
    // through transitionInvoiceAction — notify here on the same dedupe key
    // so either path mails the parent exactly once.
    if (result.becamePaid) {
      await notifyInvoiceEvent(client, invoice, 'PAID')
    }
    return { ok: true, error: null, paidIdr: result.paidIdr, becamePaid: result.becamePaid }
  } catch (e) {
    return fail(billingError(e))
  }
}

export async function deletePaymentAction(paymentId: string): Promise<BillingActionState> {
  const admin = await requireAdmin()
  if (!isUuid(paymentId)) return { ok: false, error: 'Pembayaran tidak valid.' }
  const client = createServiceRoleClient()
  let invoiceId = ''
  try {
    const result = await deletePayment(client, paymentId, admin.id)
    invoiceId = result.invoiceId
  } catch (e) {
    return { ok: false, error: billingError(e) }
  }
  revalidatePath('/admin/billing')
  revalidatePath(`/admin/billing/${invoiceId}`)
  return { ok: true, error: null }
}

/* Draft cleanup — the lifecycle trigger refuses deletes once an invoice has
   been published; this action exists for abandoning unfinished drafts. */
export async function deleteDraftInvoiceAction(
  _prev: BillingActionState,
  formData: FormData
): Promise<BillingActionState> {
  await requireAdmin()
  const invoiceId = String(formData.get('invoiceId') ?? '').trim()
  if (!isUuid(invoiceId)) return { ok: false, error: 'Invoice tidak valid.' }
  const client = createServiceRoleClient()
  try {
    await deleteDraftInvoice(client, invoiceId)
  } catch (e) {
    return { ok: false, error: billingError(e) }
  }
  revalidatePath('/admin/billing')
  redirect('/admin/billing')
}
