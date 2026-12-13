import type { NextRequest } from 'next/server'
import { requireAdmin } from '@/lib/admin/auth'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { exportRegistrations } from '@/lib/admin/data'
import { csvFileName, toCsv } from '@/lib/admin/csv'
import { formatDate, formatDateTime, REGISTRATION_STATUS_LABELS } from '@/lib/admin/format'
import { REGISTRATION_STATUSES, type RegistrationStatus } from '@/types/admin'

const HEADERS = [
  'No. Registrasi',
  'Masuk',
  'Orang Tua',
  'Telepon',
  'Email',
  'Nama Anak',
  'Nama Panggilan',
  'Tanggal Lahir',
  'Jenis Kelamin',
  'Program',
  'Status',
  'Catatan',
] as const

export async function GET(request: NextRequest) {
  await requireAdmin()
  const sp = request.nextUrl.searchParams
  const rawStatus = sp.get('status') ?? ''
  const status = (REGISTRATION_STATUSES as readonly string[]).includes(rawStatus)
    ? rawStatus
    : ''

  try {
    const rows = await exportRegistrations(createServiceRoleClient(), {
      status,
      search: sp.get('q') ?? '',
    })
    const label = (s: string) => REGISTRATION_STATUS_LABELS[s as RegistrationStatus] ?? s
    const csv = toCsv(
      HEADERS,
      rows.map((r) => [
        r.registration_number,
        formatDateTime(r.created_at),
        r.parent_name,
        r.parent_phone,
        r.parent_email,
        r.child_full_name,
        r.child_nickname,
        formatDate(r.child_dob),
        r.gender === 'L' ? 'Laki-laki' : 'Perempuan',
        r.program_applied,
        label(r.status),
        r.notes,
      ])
    )
    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${csvFileName('registrations')}"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (e) {
    console.error('[admin] registrations export failed:', e)
    return new Response('Gagal mengekspor data.', { status: 500 })
  }
}
