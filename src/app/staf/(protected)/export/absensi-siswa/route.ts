import type { NextRequest } from 'next/server'
import { requireStaffRole } from '@/lib/staff/auth'
import { STAFF_LEADER_ROLES, todayWibIso } from '@/lib/staff/access'
import { staffDataClient } from '@/lib/staff/data'
import { firstParam, isUuid } from '@/lib/admin/access'
import {
  csvDocument,
  monthToDateRange,
  parseDateRange,
  renderPrintableReport,
  reportResponse,
} from '@/lib/export/core'
import {
  buildStudentRecapSection,
  listAttendanceInRange,
  listRecapRombels,
  listRecapStudents,
  studentRecapSubtitle,
} from '@/lib/export/attendance'
import { ATTENDANCE_SESSIONS } from '@/types/admin'

/* GET /staf/export/absensi-siswa?rombel=<id>&session=<PAGI|SIANG>&from=&to=&format=csv|html
   Leader-only (ADMIN + KEPALA_SEKOLAH): requireStaffRole redirects everyone
   else — guru to /staf, parents/anon to /staf/login — before any data read.
   The reads then run through the session's own client, so RLS is the second
   boundary on every row. */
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

  const rombelId = firstParam(sp.get('rombel') ?? '')
  if (rombelId && !isUuid(rombelId)) {
    return new Response('Rombel tidak valid.', { status: 400 })
  }
  const rawSession = firstParam(sp.get('session') ?? '')
  const session = (ATTENDANCE_SESSIONS as readonly string[]).includes(rawSession)
    ? rawSession
    : ''

  try {
    const client = await staffDataClient(identity)
    const [students, rombels, entries] = await Promise.all([
      listRecapStudents(client, rombelId || undefined),
      listRecapRombels(client),
      listAttendanceInRange(client, range.value, session || undefined),
    ])
    const section = buildStudentRecapSection(entries, students, rombels)
    const rombelName = rombelId
      ? (rombels.find((r) => r.id === rombelId)?.name ?? rombelId)
      : ''
    const subtitle = studentRecapSubtitle(range.value, rombelName, session)
    return reportResponse(
      sp.get('format') ?? '',
      'rekap-absensi-siswa',
      csvDocument([section]),
      renderPrintableReport({
        title: 'Rekap Absensi Siswa',
        subtitle,
        sections: [section],
        generatedAt: new Date(),
      })
    )
  } catch (e) {
    console.error('[staf] student attendance export failed:', e)
    return new Response('Gagal mengekspor data.', { status: 500 })
  }
}
