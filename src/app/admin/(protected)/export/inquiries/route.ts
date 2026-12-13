import type { NextRequest } from 'next/server'
import { requireAdmin } from '@/lib/admin/auth'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { exportInquiries } from '@/lib/admin/data'
import { csvFileName, toCsv } from '@/lib/admin/csv'
import { formatDate, formatDateTime, INQUIRY_STATUS_LABELS } from '@/lib/admin/format'
import { INQUIRY_STATUSES, type InquiryStatus } from '@/types/admin'

const HEADERS = [
  'Masuk',
  'Orang Tua',
  'Nama Anak',
  'Usia Anak',
  'Telepon',
  'Email',
  'Tanggal Kunjungan',
  'Status',
  'Catatan',
] as const

export async function GET(request: NextRequest) {
  await requireAdmin()
  const sp = request.nextUrl.searchParams
  const rawStatus = sp.get('status') ?? ''
  const status = (INQUIRY_STATUSES as readonly string[]).includes(rawStatus) ? rawStatus : ''

  try {
    const rows = await exportInquiries(createServiceRoleClient(), {
      status,
      search: sp.get('q') ?? '',
    })
    const label = (s: string) => INQUIRY_STATUS_LABELS[s as InquiryStatus] ?? s
    const csv = toCsv(
      HEADERS,
      rows.map((r) => [
        formatDateTime(r.created_at),
        r.parent_name,
        r.child_name,
        r.child_age,
        r.phone_number,
        r.email,
        formatDate(r.preferred_visit_date),
        label(r.status),
        r.notes,
      ])
    )
    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${csvFileName('inquiries')}"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (e) {
    console.error('[admin] inquiries export failed:', e)
    return new Response('Gagal mengekspor data.', { status: 500 })
  }
}
