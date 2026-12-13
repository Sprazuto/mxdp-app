import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { checkRateLimitDistributed, getClientIp } from '@/lib/rate-limit'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { findRegistrationByCredentials } from '@/lib/supabase/registration-lookup'
import { childDisplayName } from '@/lib/registration-documents'
import type { DocumentKind, RegistrationStatusView } from '@/types/registration-documents'

// Max 10 status lookups per IP per 10 minutes. Enforced atomically in
// Postgres across instances via migration 03; degrades to instance-local
// limiting otherwise. See src/lib/rate-limit.ts.
const RATE_LIMIT = { limit: 10, windowMs: 10 * 60_000 }

const lookupSchema = z.object({
  registrationNumber: z.string().min(4).max(64),
  phone: z.string().min(5).max(30),
})

/* One message for every failure mode — bad format, unknown registration
   number and phone mismatch must be indistinguishable, or the endpoint
   becomes a registration enumerator. */
const GENERIC_ERROR =
  'Nomor registrasi atau nomor WhatsApp tidak cocok. Periksa kembali data Anda.'

const genericFailure = () =>
  NextResponse.json({ message: GENERIC_ERROR }, { status: 404 })

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request)
    const rate = await checkRateLimitDistributed(`status:${ip}`, RATE_LIMIT.limit, RATE_LIMIT.windowMs)
    if (rate.degraded) {
      console.warn('[ppdb-status] distributed rate limiter unavailable; decision is instance-local only')
    }
    if (!rate.allowed) {
      return NextResponse.json(
        { message: 'Terlalu banyak permintaan. Silakan coba lagi nanti.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      )
    }

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return genericFailure()
    }

    const parsed = lookupSchema.safeParse(body)
    if (!parsed.success) return genericFailure()

    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      console.error('[ppdb-status] Supabase service env vars missing; cannot look up registration')
      return NextResponse.json(
        { message: 'Layanan belum dikonfigurasi. Silakan coba lagi nanti.' },
        { status: 503 }
      )
    }

    const supabase = createServiceRoleClient()
    const registration = await findRegistrationByCredentials(
      supabase,
      parsed.data.registrationNumber,
      parsed.data.phone
    )
    if (!registration) return genericFailure()

    const { data: docs, error: docsError } = await supabase
      .from('registration_documents')
      .select('kind, created_at')
      .eq('registration_id', registration.id)
      .order('created_at', { ascending: true })
    if (docsError) {
      console.error('[ppdb-status] documents query failed:', docsError)
    }

    const view: RegistrationStatusView = {
      registrationNumber: registration.registration_number,
      childName: childDisplayName(registration.child_nickname, registration.child_full_name),
      program: registration.program_applied,
      status: registration.status,
      createdAt: registration.created_at,
      documents: (docs ?? []).map((doc) => ({
        kind: doc.kind as DocumentKind,
        createdAt: doc.created_at as string,
      })),
    }
    return NextResponse.json(view)
  } catch (error) {
    console.error('PPDB status lookup error:', error)
    return NextResponse.json(
      { message: 'Terjadi kesalahan server' },
      { status: 500 }
    )
  }
}
