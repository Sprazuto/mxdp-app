import type { NextRequest } from 'next/server'
import { requireStaffRole } from '@/lib/staff/auth'
import { STAFF_LEADER_ROLES, todayWibIso } from '@/lib/staff/access'
import { listStaffDirectory, staffDataClient } from '@/lib/staff/data'
import {
  csvDocument,
  monthToDateRange,
  parseDateRange,
  renderPrintableReport,
  reportResponse,
} from '@/lib/export/core'
import {
  buildStaffRecapSection,
  listStaffAttendanceInRange,
} from '@/lib/export/attendance'

/* GET /staf/export/absensi-staf?from=&to=&format=csv|html
   Leader-only like the other recap exports — a guru never reaches the data
   reads (redirect), parents/anon land on /staf/login. */
export async function GET(request: NextRequest) {
  const identity = await requireStaffRole(STAFF_LEADER_ROLES)
  const sp = request.nextUrl.searchParams

  const today = todayWibIso()
  const fallback = monthToDateRange(today)
  const range = parseDateRange(
    sp.get('from') || fallback.from,
    sp.get('to') || fallback.to
  )
  if (!range.ok) return new Response(range.error, { status: 400 })

  try {
    const client = await staffDataClient(identity)
    const [staff, entries] = await Promise.all([
      listStaffDirectory(client),
      listStaffAttendanceInRange(client, range.value),
    ])
    const section = buildStaffRecapSection(entries, staff)
    return reportResponse(
      sp.get('format') ?? '',
      'rekap-absensi-staf',
      csvDocument([section]),
      renderPrintableReport({
        title: 'Rekap Absensi Staf',
        subtitle: `Rentang ${range.value.from} s.d. ${range.value.to}`,
        sections: [section],
        generatedAt: new Date(),
      })
    )
  } catch (e) {
    console.error('[staf] staff attendance export failed:', e)
    return new Response('Gagal mengekspor data.', { status: 500 })
  }
}
