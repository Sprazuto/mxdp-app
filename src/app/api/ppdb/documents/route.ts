import { NextRequest, NextResponse } from 'next/server'
import { checkRateLimitDistributed, getClientIp } from '@/lib/rate-limit'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { findRegistrationByCredentials } from '@/lib/supabase/registration-lookup'
import {
  detectDocumentMime,
  DOCUMENTS_BUCKET,
  extensionForMime,
  isDocumentKind,
  MAX_DOCUMENT_SIZE_BYTES,
  MAX_DOCUMENTS_PER_REGISTRATION,
  sanitizeOriginalFilename,
} from '@/lib/registration-documents'
import { SITE } from '@/lib/site'

// Max 10 upload attempts per IP per 10 minutes — the per-registration cap
// (6 documents) is enforced below on top of this. Enforced atomically in
// Postgres via migration 03; degrades to instance-local limiting otherwise.
const RATE_LIMIT = { limit: 10, windowMs: 10 * 60_000 }

const GENERIC_ERROR =
  'Nomor registrasi atau nomor WhatsApp tidak cocok. Periksa kembali data Anda.'

export async function POST(request: NextRequest) {
  try {
    if (SITE.demoForms) {
      return NextResponse.json(
        { message: 'Formulir ini masih dalam mode demo; data tidak dikirim maupun disimpan.' },
        { status: 503 }
      )
    }

    const ip = getClientIp(request)
    const rate = await checkRateLimitDistributed(`docs:${ip}`, RATE_LIMIT.limit, RATE_LIMIT.windowMs)
    if (rate.degraded) {
      console.warn('[ppdb-docs] distributed rate limiter unavailable; decision is instance-local only')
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
      return NextResponse.json({ message: 'Data tidak valid' }, { status: 400 })
    }

    const registrationNumber = form.get('registrationNumber')
    const phone = form.get('phone')
    const kind = form.get('kind')
    const file = form.get('file')

    if (
      typeof registrationNumber !== 'string' ||
      typeof phone !== 'string' ||
      typeof kind !== 'string' ||
      !isDocumentKind(kind)
    ) {
      return NextResponse.json({ message: 'Data tidak valid' }, { status: 400 })
    }

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ message: 'Berkas wajib diunggah' }, { status: 400 })
    }
    if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
      return NextResponse.json(
        { message: 'Ukuran berkas melebihi batas maksimal 4 MB' },
        { status: 400 }
      )
    }

    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      console.error('[ppdb-docs] Supabase service env vars missing; cannot store document')
      return NextResponse.json(
        { message: 'Layanan belum dikonfigurasi. Silakan coba lagi nanti.' },
        { status: 503 }
      )
    }

    const supabase = createServiceRoleClient()

    // Re-verify on every upload — holding the status page open proves nothing.
    const registration = await findRegistrationByCredentials(
      supabase,
      registrationNumber,
      phone
    )
    if (!registration) {
      return NextResponse.json({ message: GENERIC_ERROR }, { status: 404 })
    }

    // The bytes decide the MIME type — the client Content-Type header and the
    // file extension are both caller-controlled.
    const bytes = new Uint8Array(await file.arrayBuffer())
    const mime = detectDocumentMime(bytes)
    if (!mime) {
      return NextResponse.json(
        { message: 'Format berkas harus PDF, JPG, PNG, atau WebP' },
        { status: 415 }
      )
    }

    // Advisory pre-check: skips the storage round-trip when the cap is
    // already reached. The authoritative boundary is the migration-06
    // BEFORE INSERT trigger — it serializes on the parent row lock, so the
    // insert below stays correct even when this count is stale (TOCTOU).
    const { count, error: countError } = await supabase
      .from('registration_documents')
      .select('id', { count: 'exact', head: true })
      .eq('registration_id', registration.id)
    if (countError) {
      console.error('[ppdb-docs] document count failed:', countError)
      return NextResponse.json({ message: 'Terjadi kesalahan server' }, { status: 500 })
    }
    if ((count ?? 0) >= MAX_DOCUMENTS_PER_REGISTRATION) {
      return NextResponse.json(
        { message: `Maksimal ${MAX_DOCUMENTS_PER_REGISTRATION} dokumen per pendaftaran` },
        { status: 400 }
      )
    }

    // Path convention from migration 05: <registration_id>/<document_id>.<ext>
    const documentId = crypto.randomUUID()
    const storagePath = `${registration.id}/${documentId}.${extensionForMime(mime)}`

    const { error: uploadError } = await supabase.storage
      .from(DOCUMENTS_BUCKET)
      .upload(storagePath, bytes, { contentType: mime, upsert: false })
    if (uploadError) {
      console.error('[ppdb-docs] storage upload failed:', uploadError)
      return NextResponse.json(
        { message: 'Gagal menyimpan berkas. Silakan coba lagi.' },
        { status: 500 }
      )
    }

    const { data: inserted, error: insertError } = await supabase
      .from('registration_documents')
      .insert({
        id: documentId,
        registration_id: registration.id,
        kind,
        storage_path: storagePath,
        original_name: sanitizeOriginalFilename(file.name),
        mime_type: mime,
        size_bytes: bytes.length,
      })
      .select('id, kind, created_at')
      .single()
    if (insertError) {
      console.error('[ppdb-docs] metadata insert failed:', insertError)
      await supabase.storage.from(DOCUMENTS_BUCKET).remove([storagePath])
      // The migration-06 trigger rejects a race this route's pre-check could
      // not see — report it as the same cap the parent already understands.
      const overLimit =
        insertError.code === '23514' &&
        insertError.message?.includes('document_count_exceeded')
      return NextResponse.json(
        {
          message: overLimit
            ? `Maksimal ${MAX_DOCUMENTS_PER_REGISTRATION} dokumen per pendaftaran`
            : 'Gagal menyimpan data dokumen. Silakan coba lagi.',
        },
        { status: overLimit ? 400 : 500 }
      )
    }

    return NextResponse.json({
      success: true,
      document: {
        id: inserted.id,
        kind: inserted.kind,
        createdAt: inserted.created_at,
      },
    })
  } catch (error) {
    console.error('PPDB document upload error:', error)
    return NextResponse.json(
      { message: 'Terjadi kesalahan server' },
      { status: 500 }
    )
  }
}
