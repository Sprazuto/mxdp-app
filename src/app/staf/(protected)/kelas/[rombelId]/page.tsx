import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { requireStaffRole } from '@/lib/staff/auth'
import { firstParam, isUuid } from '@/lib/admin/access'
import { isAttendanceDate } from '@/lib/admin/attendance'
import { todayWibIso } from '@/lib/staff/access'
import {
  buildSheetRows,
  getRombel,
  listClassAttendance,
  listRombelStudents,
  staffDataClient,
} from '@/lib/staff/data'
import { BackLink } from '@/components/admin/ui'
import { ClassAttendanceSheet } from '@/components/staff/ClassAttendanceSheet'
import { ATTENDANCE_SESSIONS } from '@/types/admin'

export const metadata: Metadata = { title: 'Absensi Kelas — Portal Staf' }

export default async function ClassAttendancePage({
  params,
  searchParams,
}: {
  params: Promise<{ rombelId: string }>
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const identity = await requireStaffRole(['GURU'])
  const { rombelId } = await params
  if (!isUuid(rombelId)) notFound()
  const sp = await searchParams
  const date = isAttendanceDate(firstParam(sp.date)) ? firstParam(sp.date) : todayWibIso()
  const rawSession = firstParam(sp.session)
  const session = (ATTENDANCE_SESSIONS as readonly string[]).includes(rawSession)
    ? rawSession
    : 'PAGI'

  const client = await staffDataClient(identity)
  /* Under RLS a guru only resolves her OWN rombels — an out-of-scope id
     yields null and 404s instead of leaking that the rombel exists. */
  const rombel = await getRombel(client, rombelId)
  if (!rombel) notFound()

  const students = await listRombelStudents(client, rombelId)
  const entries = await listClassAttendance(
    client,
    students.map((s) => s.id),
    date,
    session
  )
  const rows = buildSheetRows(students, entries)

  return (
    <div className="adm-detail">
      <BackLink href="/staf/kelas">Kelas Saya</BackLink>
      <h1>Absensi {rombel.name}</h1>
      <ClassAttendanceSheet
        rombelId={rombelId}
        date={date}
        session={session}
        rows={rows}
      />
    </div>
  )
}
