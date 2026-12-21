'use server'

import { revalidatePath } from 'next/cache'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { requireStaff } from '@/lib/staff/auth'
import { isLeaderRole } from '@/lib/staff/access'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import { isUuid } from '@/lib/admin/access'
import {
  isPaymentMethod,
  isValidPaidOnDate,
  parseIdrAmount,
  todayIso,
} from './core'
import { notifyInvoiceEvent } from './actions'
import { BillingDataError, getInvoice, recordPayment } from './data'
import { getPaymentSubmission, SubmissionDataError } from './submissions'
import { parseStaffNote } from './submission-core'

export interface VerifySubmissionState {
  ok: boolean
  error: string | null
  message: string | null
}

const idle: VerifySubmissionState = { ok: false, error: null, message: null }

function submissionError(e: unknown): string {
  return e instanceof SubmissionDataError || e instanceof BillingDataError
    ? e.message
    : 'Terjadi kesalahan. Coba lagi.'
}

/* Leader verification of a parent's "sudah bayar" confirmation. Two
   deliberate trust boundaries:
   - requireStaff + leader role + a REAL staff row — verified_by points at
     staff.id, so an env-allowlist admin session without a staff row is
     read-only here (identical to decideLeaveRequestAction).
   - The status flip goes ONLY through the verify_payment_submission() RPC
     (SECURITY DEFINER, migration 18) on the caller's own auth client —
     the role check and the verified_by = current_staff_id() assignment
     happen inside Postgres; the app never writes those columns directly.

   On APPROVED the payment itself is recorded through the EXISTING
   recordPayment() ledger path (migration 08/11 guards: SENT-only inserts,
   overpayment backstop, auto-close to PAID) — nothing here duplicates it.
   Order matters: record first, then mark APPROVED. If the RPC call fails
   after a successful record, a retry finds the invoice already PAID and
   skips straight to the verification mark — self-healing, never
   double-recording. */
export async function verifyPaymentSubmissionAction(
  _prev: VerifySubmissionState,
  formData: FormData
): Promise<VerifySubmissionState> {
  const identity = await requireStaff()
  if (!isLeaderRole(identity.role)) {
    return { ...idle, error: 'Hanya admin atau kepala sekolah yang memverifikasi pembayaran.' }
  }
  if (!identity.staff) {
    return { ...idle, error: 'Akun admin tanpa profil staf tidak bisa memverifikasi.' }
  }
  if (!isSupabaseConfigured()) {
    return { ...idle, error: 'Layanan belum dikonfigurasi.' }
  }

  const submissionId = String(formData.get('submissionId') ?? '').trim()
  const decision = String(formData.get('decision') ?? '').trim().toUpperCase()
  if (!isUuid(submissionId)) return { ...idle, error: 'Konfirmasi tidak valid.' }
  if (decision !== 'APPROVED' && decision !== 'REJECTED') {
    return { ...idle, error: 'Keputusan tidak dikenal.' }
  }
  const staffNote = parseStaffNote(String(formData.get('staffNote') ?? ''), decision)
  if (!staffNote.ok) return { ...idle, error: staffNote.error }

  const service = createServiceRoleClient()
  let invoiceId = ''

  if (decision === 'APPROVED') {
    const amountIdr = parseIdrAmount(String(formData.get('amount') ?? ''))
    if (amountIdr === null) {
      return { ...idle, error: 'Jumlah pembayaran tidak valid — isi angka rupiah tanpa desimal.' }
    }
    const paidOn = String(formData.get('paidOn') ?? '').trim()
    if (!isValidPaidOnDate(paidOn, todayIso())) {
      return { ...idle, error: 'Tanggal pembayaran tidak valid (tidak boleh di masa depan).' }
    }
    const method = String(formData.get('method') ?? '').trim()
    if (!isPaymentMethod(method)) {
      return { ...idle, error: 'Metode pembayaran tidak dikenal.' }
    }

    let invoice
    try {
      const submission = await getPaymentSubmission(service, submissionId)
      if (!submission) return { ...idle, error: 'Konfirmasi tidak ditemukan.' }
      if (submission.status !== 'PENDING') {
        return { ...idle, error: 'Konfirmasi ini sudah diverifikasi.' }
      }
      invoiceId = submission.invoice_id
      invoice = await getInvoice(service, submission.invoice_id)
      if (!invoice) return { ...idle, error: 'Invoice tidak ditemukan.' }

      if (invoice.status === 'SENT') {
        const result = await recordPayment(
          service,
          invoice,
          {
            amountIdr,
            paidOn,
            method,
            note: staffNote.value
              ? `Verifikasi konfirmasi orang tua — ${staffNote.value}`
              : 'Verifikasi konfirmasi orang tua',
          },
          identity.user.id
        )
        if (result.becamePaid) {
          // The auto-close to PAID happened inside recordPayment — notify on
          // the same dedupe key as recordPaymentAction so the parent is
          // mailed exactly once whichever path ran.
          await notifyInvoiceEvent(service, invoice, 'PAID')
        }
      } else if (invoice.status !== 'PAID') {
        // DRAFT/VOID can never carry a submission; PAID means a previous
        // attempt already recorded the money — fall through to the mark.
        return { ...idle, error: 'Invoice tidak dapat diverifikasi pada status ini.' }
      }
    } catch (e) {
      return { ...idle, error: submissionError(e) }
    }
  } else {
    try {
      const submission = await getPaymentSubmission(service, submissionId)
      if (!submission) return { ...idle, error: 'Konfirmasi tidak ditemukan.' }
      invoiceId = submission.invoice_id
    } catch (e) {
      return { ...idle, error: submissionError(e) }
    }
  }

  // The decision itself — auth client + RPC, so verified_by is forced to
  // the caller's staff row inside Postgres (never caller-supplied).
  const supabase = await createSupabaseAuthClient()
  const { error: rpcError } = await supabase.rpc('verify_payment_submission', {
    p_submission_id: submissionId,
    p_status: decision,
    p_notes: staffNote.value,
  })
  if (rpcError) {
    const msg = typeof rpcError.message === 'string' ? rpcError.message : ''
    if (msg.includes('sudah diverifikasi') || msg.includes('tidak ditemukan')) {
      return { ...idle, error: 'Konfirmasi ini sudah diverifikasi atau tidak ditemukan.' }
    }
    if (msg.includes('hanya admin atau kepala sekolah')) {
      return { ...idle, error: 'Hanya admin atau kepala sekolah yang memverifikasi pembayaran.' }
    }
    console.error('[billing] verify_payment_submission failed:', rpcError.message)
    return { ...idle, error: 'Gagal menyimpan verifikasi. Coba lagi.' }
  }

  revalidatePath('/staf')
  revalidatePath('/staf/pembayaran')
  revalidatePath('/admin/billing')
  if (invoiceId) revalidatePath(`/admin/billing/${invoiceId}`)
  return {
    ok: true,
    error: null,
    message:
      decision === 'APPROVED'
        ? 'Konfirmasi disetujui — pembayaran dicatat ke ledger invoice.'
        : 'Konfirmasi ditolak — catatan terlihat oleh orang tua.',
  }
}
