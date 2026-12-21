import { NextRequest, NextResponse } from 'next/server'
import { getStaffSession } from '@/lib/staff/auth'
import { isLeaderRole } from '@/lib/staff/access'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { isUuid } from '@/lib/admin/access'
import { getPaymentSubmission, SubmissionDataError } from '@/lib/billing/submissions'
import { PAYMENT_PROOFS_BUCKET } from '@/lib/billing/submission-core'

/* Streams one proof image from the private `payment-proofs` bucket to a
   verified leader session. A proxy (not a signed URL) so the object stays
   behind a fresh authorization check on every view — a leaked link
   outside the session expires with it, and the page's CSP img-src 'self'
   keeps working. */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!isSupabaseConfigured()) {
      return NextResponse.json({ message: 'Layanan belum dikonfigurasi.' }, { status: 503 })
    }

    // Same boundary as the /staf pages, as JSON statuses: only staff with a
    // leader role — and the env-allowlist admin fallback — may view a proof.
    const session = await getStaffSession()
    const leader =
      (session.kind === 'staff' && isLeaderRole(session.staff.role)) ||
      session.kind === 'admin-fallback'
    if (!leader) {
      return NextResponse.json({ message: 'Tidak diizinkan.' }, { status: 403 })
    }

    const { id } = await params
    if (!isUuid(id)) {
      return NextResponse.json({ message: 'Konfirmasi tidak valid.' }, { status: 400 })
    }

    const service = createServiceRoleClient()
    const submission = await getPaymentSubmission(service, id)
    if (!submission) {
      return NextResponse.json({ message: 'Konfirmasi tidak ditemukan.' }, { status: 404 })
    }

    const { data, error } = await service.storage
      .from(PAYMENT_PROOFS_BUCKET)
      .download(submission.bukti_url)
    if (error || !data) {
      console.error('[payment-proofs] download failed:', error?.message)
      return NextResponse.json({ message: 'Berkas bukti tidak ditemukan.' }, { status: 404 })
    }

    const ext = submission.bukti_url.split('.').pop()?.toLowerCase()
    const contentType =
      ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg'
    const bytes = await data.arrayBuffer()
    return new NextResponse(bytes, {
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(bytes.byteLength),
        'Cache-Control': 'private, max-age=60',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (e) {
    if (e instanceof SubmissionDataError) {
      return NextResponse.json({ message: e.message }, { status: 500 })
    }
    console.error('payment proof fetch error:', e)
    return NextResponse.json({ message: 'Terjadi kesalahan server.' }, { status: 500 })
  }
}
