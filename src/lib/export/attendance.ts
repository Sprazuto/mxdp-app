/* Recap-export data layer for the staff portal (/staf/export/*). Injected
   client like lib/staff/data.ts: leader sessions read through their own
   auth client (migration-13 RLS scopes the rows), the admin-fallback
   session reads through the service role — the route decides, this module
   stays unit-testable with the fake PostgREST server. */
import type { SupabaseClient } from '@supabase/supabase-js'
import { STAFF_ROLE_LABELS } from '../staff/access.ts'
import {
  ATTENDANCE_SESSION_LABELS,
  ATTENDANCE_STATUS_LABELS,
} from '../admin/format.ts'
import {
  ATTENDANCE_STATUSES,
  type AttendanceStatus,
} from '../../types/admin.ts'
import {
  STAFF_ATTENDANCE_STATUSES,
  type StaffAttendanceEntry,
  type StaffMember,
  type StaffAttendanceStatus,
} from '../../types/staff.ts'
import { ExportDataError, type ReportSection } from './core.ts'

type QueryClient = Pick<SupabaseClient, 'from'>

/* A PAUD roster × school-year of entries is far below this — the bound
   exists so a bad query can never stream an unbounded scan to the client. */
export const EXPORT_ROW_LIMIT = 10_000
export const EXPORT_STUDENT_LIMIT = 2_000

/* ------------------------------------------------------ siswa per rombel */

export interface RecapStudent {
  id: string
  registration_number: string
  child_full_name: string
  rombel_id: string | null
}

export interface RecapRombel {
  id: string
  name: string
}

/* The ACCEPTED roster the recap aggregates over — rombel membership is the
   CURRENT assignment; a student who moved mid-range reports under the
   rombel she belongs to today. */
export async function listRecapStudents(
  client: QueryClient,
  rombelId?: string
): Promise<RecapStudent[]> {
  let query = client
    .from('registrations')
    .select('id, registration_number, child_full_name, rombel_id')
    .eq('status', 'ACCEPTED')
    .order('child_full_name', { ascending: true })
    .limit(EXPORT_STUDENT_LIMIT)
  if (rombelId) query = query.eq('rombel_id', rombelId)
  const { data, error } = await query
  if (error) throw new ExportDataError(error.message)
  return (data ?? []) as RecapStudent[]
}

export async function listRecapRombels(client: QueryClient): Promise<RecapRombel[]> {
  const { data, error } = await client
    .from('rombel')
    .select('id, name')
    .order('name')
  if (error) throw new ExportDataError(error.message)
  return (data ?? []) as RecapRombel[]
}

export interface RangeAttendanceEntry {
  registration_id: string
  attendance_date: string
  session: string
  status: string
}

/* Every recorded entry inside [from, to] — optionally narrowed to one
   session. Scoping to the exported roster happens in JS (bucket by
   registration_id) rather than a giant .in() list, so the URL stays small
   no matter how many students the rombel holds. */
export async function listAttendanceInRange(
  client: QueryClient,
  range: { from: string; to: string },
  session?: string
): Promise<RangeAttendanceEntry[]> {
  let query = client
    .from('attendance_entries')
    .select('registration_id, attendance_date, session, status')
    .gte('attendance_date', range.from)
    .lte('attendance_date', range.to)
    .order('attendance_date', { ascending: true })
    .limit(EXPORT_ROW_LIMIT)
  if (session) query = query.eq('session', session)
  const { data, error } = await query
  if (error) throw new ExportDataError(error.message)
  return (data ?? []) as RangeAttendanceEntry[]
}

/* Per-student pivot: one row per rostered student with status tallies —
   every recorded session entry counts once (a PAGI+SIANG day contributes
   two entries). Students with no entries still appear, with zeros. */
export function buildStudentRecapSection(
  entries: readonly RangeAttendanceEntry[],
  students: readonly RecapStudent[],
  rombels: readonly RecapRombel[]
): ReportSection {
  const rombelNameBy = new Map(rombels.map((r) => [r.id, r.name]))
  const countsByStudent = new Map<string, Record<string, number>>()
  for (const e of entries) {
    const counts = countsByStudent.get(e.registration_id) ?? {}
    counts[e.status] = (counts[e.status] ?? 0) + 1
    countsByStudent.set(e.registration_id, counts)
  }

  const rows: (string | number)[][] = []
  /* Rombel order follows the directory's name sort; students keep their
     name order inside each rombel. */
  const sorted = [...students].sort((a, b) => {
    const ra = rombelNameBy.get(a.rombel_id ?? '') ?? 'ZZZ'
    const rb = rombelNameBy.get(b.rombel_id ?? '') ?? 'ZZZ'
    if (ra !== rb) return ra < rb ? -1 : 1
    return a.child_full_name < b.child_full_name ? -1 : 1
  })
  for (const student of sorted) {
    const counts = countsByStudent.get(student.id) ?? {}
    const recorded = Object.values(counts).reduce((sum, n) => sum + n, 0)
    rows.push([
      rombelNameBy.get(student.rombel_id ?? '') ?? '—',
      student.registration_number,
      student.child_full_name,
      ...ATTENDANCE_STATUSES.map((s) => counts[s] ?? 0),
      recorded,
    ])
  }

  return {
    headers: [
      'Rombel',
      'No. Registrasi',
      'Nama Siswa',
      ...ATTENDANCE_STATUSES.map((s) => ATTENDANCE_STATUS_LABELS[s as AttendanceStatus]),
      'Total Tercatat',
    ],
    rows,
  }
}

export function studentRecapSubtitle(
  range: { from: string; to: string },
  rombelName: string,
  session: string
): string {
  const sessionLabel = session
    ? (ATTENDANCE_SESSION_LABELS[session as keyof typeof ATTENDANCE_SESSION_LABELS] ?? session)
    : 'Semua sesi'
  return `Rentang ${range.from} s.d. ${range.to} · Rombel: ${rombelName || 'Semua rombel'} · Sesi: ${sessionLabel}`
}

/* -------------------------------------------------------------- staf */

export async function listStaffAttendanceInRange(
  client: QueryClient,
  range: { from: string; to: string }
): Promise<StaffAttendanceEntry[]> {
  const { data, error } = await client
    .from('staff_attendance')
    .select('id, staff_id, work_date, status, check_in_at, check_out_at, notes')
    .gte('work_date', range.from)
    .lte('work_date', range.to)
    .order('work_date', { ascending: true })
    .limit(EXPORT_ROW_LIMIT)
  if (error) throw new ExportDataError(error.message)
  return (data ?? []) as StaffAttendanceEntry[]
}

const STAFF_ATTENDANCE_LABELS: Record<StaffAttendanceStatus, string> = {
  HADIR: 'Hadir',
  SAKIT: 'Sakit',
  IZIN: 'Izin',
  CUTI: 'Cuti',
}

/* Per-member pivot over the whole directory (inactive members included —
   their historical rows still count for the period they worked). Members
   with no entries appear with zeros, matching the on-screen rekap. */
export function buildStaffRecapSection(
  entries: readonly StaffAttendanceEntry[],
  staff: readonly StaffMember[]
): ReportSection {
  const countsByStaff = new Map<string, Record<string, number>>()
  for (const e of entries) {
    const counts = countsByStaff.get(e.staff_id) ?? {}
    counts[e.status] = (counts[e.status] ?? 0) + 1
    countsByStaff.set(e.staff_id, counts)
  }
  const sorted = [...staff].sort((a, b) =>
    a.full_name < b.full_name ? -1 : 1
  )
  const rows = sorted.map((member) => {
    const counts = countsByStaff.get(member.id) ?? {}
    const recorded = Object.values(counts).reduce((sum, n) => sum + n, 0)
    return [
      member.full_name,
      member.position ?? '—',
      STAFF_ROLE_LABELS[member.role],
      member.is_active ? 'Aktif' : 'Nonaktif',
      ...STAFF_ATTENDANCE_STATUSES.map(
        (s: StaffAttendanceStatus) => counts[s] ?? 0
      ),
      recorded,
    ]
  })
  return {
    headers: [
      'Nama',
      'Jabatan',
      'Peran',
      'Status Staf',
      ...STAFF_ATTENDANCE_STATUSES.map((s) => STAFF_ATTENDANCE_LABELS[s]),
      'Total Tercatat',
    ],
    rows,
  }
}
