import { NextRequest, NextResponse } from 'next/server'
import { checkRateLimitDistributed } from '@/lib/rate-limit'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import { isUuid } from '@/lib/admin/access'
import { getParentInvoice } from '@/lib/billing/parent'
import { paymentTotals } from '@/lib/billing/core'
import {
  insertPaymentSubmission,
  listParentSubmissions,
  SubmissionDataError,
} from '@/lib/billing/submissions'
import {
  detectProofMime,
  MAX_PROOF_SIZE_BYTES,
  PAYMENT_PROOFS_BUCKET,
  parseSubmissionNote,
  proofStoragePath,
} from '@/lib/billing/submission-core'

/* A parent confirming one invoice is a rare event — 6 attempts per
   account per 10 minutes leaves plenty of room for a mistaken file pick
   while still bounding scripted upload abuse (each attempt writes a real
   storage object). */
const RATE_LIMIT = { limit: 6, windowMs: 10 * 60_000 }

/* Parent-initiated "Konfirmasi Sudah Bayar" — OFFLINE payment review, not
   a gateway: uploads the proof photo to the private `payment-proofs`
   bucket (service role — the bucket holds no public-role policies, same
   model as ppdb-documents) and files the payment_submissions row through
   the caller's OWN auth client so the migration-18 INSERT policy
   (own SENT + linked invoice only) is the real gate. */
export async function POST(request: NextRequest) {
  try {
    if (!isSupabaseConfigured()) {
      return NextResponse.json({ message: 'Layanan belum dikonfigurasi.' }, { status: 503 })
    }

    // The session cookie is the credential — same boundary requireParent()
    // enforces on the pages, returned as 401 for this JSON route.
    const supabase = await createSupabaseAuthClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ message: 'Sesi tidak valid. Silakan masuk kembali.' }, { status: 401 })
    }

    const rate = await checkRateLimitDistributed(
      `payconf:${user.id}`,
      RATE_LIMIT.limit,
      RATE_LIMIT.windowMs
    )
    if (rate.degraded) {
      console.warn('[payconf] distributed rate limiter unavailable; decision is instance-local only')
    }
    if (!rate.allowed) {
      return NextResponse.json(
        { message: 'Terlalu banyak permintaan. Silakan coba lagi nanti.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      )
    }

    let form: FormData
    try {
      form = await request.formData()
    } catch {
      return NextResponse.json({ message: 'Data tidak valid.' }, { status: 400 })
    }

    const invoiceId = String(form.get('invoiceId') ?? '').trim()
    if (!isUuid(invoiceId)) {
      return NextResponse.json({ message: 'Tagihan tidak valid.' }, { status: 400 })
    }
    const note = parseSubmissionNote(form.get('note') as string | null)
    if (!note.ok) {
      return NextResponse.json({ message: note.error }, { status: 400 })
    }

    const file = form.get('file')
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ message: 'Foto bukti pembayaran wajib diunggah.' }, { status: 400 })
    }
    if (file.size > MAX_PROOF_SIZE_BYTES) {
      return NextResponse.json(
        { message: 'Ukuran foto melebihi batas maksimal 4 MB.' },
        { status: 400 }
      )
    }

    // Ownership + payability check through the same RLS-scoped read the
    // detail page uses — an invoice this account cannot see is
    // indistinguishable from a missing one.
    const detail = await getParentInvoice(supabase, user.id, invoiceId).catch(() => null)
    if (!detail) {
      return NextResponse.json({ message: 'Tagihan tidak ditemukan.' }, { status: 404 })
    }
    if (detail.invoice.status !== 'SENT') {
      return NextResponse.json(
        { message: 'Tagihan ini tidak menunggu pembayaran.' },
        { status: 409 }
      )
    }
    const { remainingIdr } = paymentTotals(detail.invoice.amount_idr, detail.payments)
    if (remainingIdr <= 0) {
      return NextResponse.json(
        { message: 'Tagihan ini sudah lunas.' },
        { status: 409 }
      )
    }
    const existing = await listParentSubmissions(supabase, user.id, invoiceId).catch(() => [])
    if (existing.some((s) => s.status === 'PENDING')) {
      return NextResponse.json(
        { message: 'Konfirmasi sebelumnya masih menunggu verifikasi.' },
        { status: 409 }
      )
    }

    // The bytes decide the MIME type — the client Content-Type header and
    // the file extension are both caller-controlled.
    const bytes = new Uint8Array(await file.arrayBuffer())
    const mime = detectProofMime(bytes)
    if (!mime) {
      return NextResponse.json(
        { message: 'Format bukti harus JPG, PNG, atau WebP.' },
        { status: 415 }
      )
    }

    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      console.error('[payconf] service env var missing; cannot store proof')
      return NextResponse.json(
        { message: 'Layanan belum dikonfigurasi. Silakan coba lagi nanti.' },
        { status: 503 }
      )
    }
    const service = createServiceRoleClient()

    // Path convention from migration 18: <invoice_id>/<submission_id>.<ext>
    const submissionId = crypto.randomUUID()
    const storagePath = proofStoragePath(invoiceId, submissionId, mime)
    const { error: uploadError } = await service.storage
      .from(PAYMENT_PROOFS_BUCKET)
      .upload(storagePath, bytes, { contentType: mime, upsert: false })
    if (uploadError) {
      console.error('[payconf] storage upload failed:', uploadError)
      return NextResponse.json(
        { message: 'Gagal menyimpan foto bukti. Silakan coba lagi.' },
        { status: 500 }
      )
    }

    try {
      const submission = await insertPaymentSubmission(supabase, {
        invoiceId,
        parentUserId: user.id,
        note: note.value,
        buktiUrl: storagePath,
      })
      return NextResponse.json(
        {
          success: true,
          submission: {
            id: submission.id,
            status: submission.status,
            created_at: submission.created_at,
          },
        },
        { status: 201 }
      )
    } catch (e) {
      await service.storage.from(PAYMENT_PROOFS_BUCKET).remove([storagePath])
      const message =
        e instanceof SubmissionDataError ? e.message : 'Gagal menyimpan konfirmasi. Silakan coba lagi.'
      if (!(e instanceof SubmissionDataError)) {
        console.error('[payconf] submission insert failed:', e)
      }
      // RLS denial lands here too — report it as a visibility/ownership
      // failure, not a server crash.
      const status = /row-level security|permission denied/i.test(message) ? 403 : 409
      return NextResponse.json({ message }, { status })
    }
  } catch (error) {
    console.error('payment confirmation error:', error)
    return NextResponse.json({ message: 'Terjadi kesalahan server.' }, { status: 500 })
  }
}
