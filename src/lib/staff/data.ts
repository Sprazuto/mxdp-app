import type { SupabaseClient } from '@supabase/supabase-js'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { sanitizeSearch } from '@/lib/admin/access'
import type { StaffIdentity } from './auth'
import type {
  ClassAttendanceRow,
  LeaveRequest,
  LeaveRequestRow,
  Rombel,
  RombelAssignment,
  StaffAnnouncement,
  StaffAnnouncementFeedItem,
  StaffDailyRecap,
  StaffMember,
  StaffOpsSummary,
  StaffAttendanceEntry,
  StaffStudent,
} from '@/types/staff'
import { ATTENDANCE_STATUSES } from '@/types/admin'
import { announcementIsLive, sortAnnouncements } from './announcements'

export class StaffDataError extends Error {}

type QueryClient = Pick<SupabaseClient, 'from'> & Partial<Pick<SupabaseClient, 'rpc'>>

/* Which client serves a staff session's reads:
   - 'staff' sessions (a real staff row exists) read through the cookie-aware
     auth client → every query runs as `authenticated` under migration-13
     RLS, so guru↔rombel scoping is enforced by the database, not by app
     code alone. This is the surface the live RLS tests prove.
   - 'admin-fallback' (ADMIN_EMAILS, no staff row) reads through the service
     role — the same trust level the /admin area already grants it. */
export async function staffDataClient(identity: StaffIdentity): Promise<SupabaseClient> {
  if (identity.staff) return createSupabaseAuthClient()
  return createServiceRoleClient()
}

/* The exact column set granted to `authenticated` on registrations after
   migration 13 — keep in sync: anything else errors at PostgREST. */
const STUDENT_COLUMNS =
  'id, created_at, registration_number, parent_name, parent_phone, ' +
  'child_full_name, child_nickname, child_dob, gender, program_applied, status, rombel_id'

export const STAFF_PAGE_SIZE = 24
const STUDENT_SEARCH_COLUMNS = ['registration_number', 'child_full_name', 'child_nickname', 'parent_name']

/* ---------------------------------------------------------------- rombel */

export async function listAllRombels(client: QueryClient): Promise<Rombel[]> {
  const { data, error } = await client
    .from('rombel')
    .select('id, name, program, academic_year, is_active')
    .order('name')
  if (error) throw new StaffDataError(error.message)
  return (data ?? []) as Rombel[]
}

/* A guru's assigned rombels via the join table. Leaders pass
   listAllRombels instead — this path is only meaningful for GURU. */
export async function listMyRombels(client: QueryClient, staffId: string): Promise<Rombel[]> {
  const { data, error } = await client
    .from('rombel_teachers')
    .select('rombel_id, rombel:rombel_id(id, name, program, academic_year, is_active)')
    .eq('staff_id', staffId)
  if (error) throw new StaffDataError(error.message)
  return ((data ?? []) as unknown as { rombel: Rombel | null }[])
    .map((row) => row.rombel)
    .filter((r): r is Rombel => r !== null)
}

export async function listMyAssignments(
  client: QueryClient,
  staffId: string
): Promise<RombelAssignment[]> {
  const { data, error } = await client
    .from('rombel_teachers')
    .select('rombel_id, staff_id, is_homeroom')
    .eq('staff_id', staffId)
  if (error) throw new StaffDataError(error.message)
  return (data ?? []) as RombelAssignment[]
}

export async function getRombel(client: QueryClient, rombelId: string): Promise<Rombel | null> {
  const { data, error } = await client
    .from('rombel')
    .select('id, name, program, academic_year, is_active')
    .eq('id', rombelId)
    .maybeSingle()
  if (error) throw new StaffDataError(error.message)
  return (data as Rombel | null) ?? null
}

/* ------------------------------------------------------------- students */

function filteredStudents(
  client: QueryClient,
  { rombelId, term }: { rombelId?: string; term: string }
) {
  let query = client
    .from('registrations')
    .select(STUDENT_COLUMNS, { count: 'exact' })
    .eq('status', 'ACCEPTED')
    .order('child_full_name', { ascending: true })
  if (rombelId) query = query.eq('rombel_id', rombelId)
  if (term) {
    query = query.or(
      STUDENT_SEARCH_COLUMNS.map((c) => `${c}.ilike.%${term}%`).join(',')
    )
  }
  return query
}

export interface StudentListResult {
  rows: StaffStudent[]
  total: number
  page: number
  pageSize: number
  pageCount: number
}

export async function listStudents(
  client: QueryClient,
  { rombelId, search, page = 1 }: { rombelId?: string; search?: string; page?: number },
  pageSize = STAFF_PAGE_SIZE
): Promise<StudentListResult> {
  const term = sanitizeSearch(search ?? '')
  const from = (page - 1) * pageSize
  const { data, error, count } = await filteredStudents(client, { rombelId, term }).range(
    from,
    from + pageSize - 1
  )
  if (error) throw new StaffDataError(error.message)
  const total = count ?? 0
  return {
    rows: (data ?? []) as unknown as StaffStudent[],
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  }
}

export async function listRombelStudents(
  client: QueryClient,
  rombelId: string
): Promise<StaffStudent[]> {
  const { data, error } = await client
    .from('registrations')
    .select(STUDENT_COLUMNS)
    .eq('status', 'ACCEPTED')
    .eq('rombel_id', rombelId)
    .order('child_full_name', { ascending: true })
    .limit(200)
  if (error) throw new StaffDataError(error.message)
  return (data ?? []) as unknown as StaffStudent[]
}

export async function getStudent(
  client: QueryClient,
  id: string
): Promise<StaffStudent | null> {
  const { data, error } = await client
    .from('registrations')
    .select(STUDENT_COLUMNS)
    .eq('id', id)
    .maybeSingle()
  if (error) throw new StaffDataError(error.message)
  return (data as StaffStudent | null) ?? null
}

/* Per-rombel student counts for the guru dashboard + the leader roster —
   computed in JS: a PAUD roster is small and PostgREST has no GROUP BY. */
export async function countStudentsByRombel(client: QueryClient): Promise<Map<string, number>> {
  const { data, error } = await client
    .from('registrations')
    .select('rombel_id')
    .eq('status', 'ACCEPTED')
    .limit(2000)
  if (error) throw new StaffDataError(error.message)
  const tally = new Map<string, number>()
  for (const row of (data ?? []) as { rombel_id: string | null }[]) {
    if (!row.rombel_id) continue
    tally.set(row.rombel_id, (tally.get(row.rombel_id) ?? 0) + 1)
  }
  return tally
}

/* ---------------------------------------------------- student attendance */

const ATTENDANCE_COLUMNS = 'id, registration_id, attendance_date, session, status, notes'

export interface StudentAttendanceRow {
  id: string
  registration_id: string
  attendance_date: string
  session: string
  status: string
  notes: string | null
}

export async function listClassAttendance(
  client: QueryClient,
  registrationIds: string[],
  date: string,
  session: string
): Promise<StudentAttendanceRow[]> {
  if (registrationIds.length === 0) return []
  const { data, error } = await client
    .from('attendance_entries')
    .select(ATTENDANCE_COLUMNS)
    .in('registration_id', registrationIds)
    .eq('attendance_date', date)
    .eq('session', session)
  if (error) throw new StaffDataError(error.message)
  return (data ?? []) as StudentAttendanceRow[]
}

/* Attendance-sheet rows: students joined with their entry for the chosen
   date+session (null = not yet recorded). */
export function buildSheetRows(
  students: StaffStudent[],
  entries: StudentAttendanceRow[]
): ClassAttendanceRow[] {
  const byReg = new Map(entries.map((e) => [e.registration_id, e]))
  return students.map((student) => {
    const entry = byReg.get(student.id)
    return {
      student,
      entry: entry ? { id: entry.id, status: entry.status, notes: entry.notes } : null,
    }
  })
}

/* Recent attendance for one student (profile view) — bounded like the
   admin list so the page payload stays small. */
export async function listStudentAttendance(
  client: QueryClient,
  registrationId: string,
  limit = 20
): Promise<StudentAttendanceRow[]> {
  const { data, error } = await client
    .from('attendance_entries')
    .select(ATTENDANCE_COLUMNS)
    .eq('registration_id', registrationId)
    .order('attendance_date', { ascending: false })
    .order('session', { ascending: true })
    .limit(limit)
  if (error) throw new StaffDataError(error.message)
  return (data ?? []) as StudentAttendanceRow[]
}

/* ------------------------------------------------------ staff attendance */

export async function getSelfAttendance(
  client: QueryClient,
  staffId: string,
  workDate: string
): Promise<StaffAttendanceEntry | null> {
  const { data, error } = await client
    .from('staff_attendance')
    .select('id, staff_id, work_date, status, check_in_at, check_out_at, notes')
    .eq('staff_id', staffId)
    .eq('work_date', workDate)
    .maybeSingle()
  if (error) throw new StaffDataError(error.message)
  return (data as StaffAttendanceEntry | null) ?? null
}

export async function listSelfAttendance(
  client: QueryClient,
  staffId: string,
  limit = 14
): Promise<StaffAttendanceEntry[]> {
  const { data, error } = await client
    .from('staff_attendance')
    .select('id, staff_id, work_date, status, check_in_at, check_out_at, notes')
    .eq('staff_id', staffId)
    .order('work_date', { ascending: false })
    .limit(limit)
  if (error) throw new StaffDataError(error.message)
  return (data ?? []) as StaffAttendanceEntry[]
}

/* ------------------------------------------------------------- leaders */

export async function listStaffDirectory(client: QueryClient): Promise<StaffMember[]> {
  const { data, error } = await client
    .from('staff')
    .select('id, user_id, full_name, role, phone, position, is_active')
    .order('full_name')
  if (error) throw new StaffDataError(error.message)
  return (data ?? []) as StaffMember[]
}

export async function listStaffAttendanceForDate(
  client: QueryClient,
  workDate: string
): Promise<StaffAttendanceEntry[]> {
  const { data, error } = await client
    .from('staff_attendance')
    .select('id, staff_id, work_date, status, check_in_at, check_out_at, notes')
    .eq('work_date', workDate)
  if (error) throw new StaffDataError(error.message)
  return (data ?? []) as StaffAttendanceEntry[]
}

/* student_id → rombel_id for every ACCEPTED registration — the join the
   recap needs to bucket attendance rows by rombel. */
export async function listStudentRombelMap(
  client: QueryClient
): Promise<Map<string, string>> {
  const { data, error } = await client
    .from('registrations')
    .select('id, rombel_id')
    .eq('status', 'ACCEPTED')
    .not('rombel_id', 'is', null)
    .limit(2000)
  if (error) throw new StaffDataError(error.message)
  const map = new Map<string, string>()
  for (const row of (data ?? []) as { id: string; rombel_id: string }[]) {
    map.set(row.id, row.rombel_id)
  }
  return map
}

/* All attendance rows for a date+session across every rombel the caller may
   see — RLS already scopes this to own-rombel for guru / all for leaders. */
export async function listAttendanceForDate(
  client: QueryClient,
  date: string,
  session: string,
  limit = 1000
): Promise<StudentAttendanceRow[]> {
  const { data, error } = await client
    .from('attendance_entries')
    .select(ATTENDANCE_COLUMNS)
    .eq('attendance_date', date)
    .eq('session', session)
    .limit(limit)
  if (error) throw new StaffDataError(error.message)
  return (data ?? []) as StudentAttendanceRow[]
}

/* Leader-only aggregate counts via the migration-13 RPC — returns NULL for
   non-leader callers (the function's WHERE clause yields zero rows). */
export async function getOpsSummary(client: QueryClient): Promise<StaffOpsSummary | null> {
  if (!client.rpc) return null
  const { data, error } = await client.rpc('staff_ops_summary')
  if (error) throw new StaffDataError(error.message)
  return (data as StaffOpsSummary | null) ?? null
}

/* --------------------------------------------------------- announcements */

const ANNOUNCEMENT_COLUMNS =
  'id, author_staff_id, title, body, pinned, published_at, expires_at'

export type StaffAnnouncementWithAuthor = StaffAnnouncement & {
  author_name: string | null
}

/* The whole board for leaders — scheduled and expired items included
   (their SELECT policy covers every row). Author names come through the
   staff join, which leaders may read; NULL when the admin-fallback account
   posted the item (no staff row). */
export async function listAllAnnouncements(
  client: QueryClient
): Promise<StaffAnnouncementWithAuthor[]> {
  const { data, error } = await client
    .from('staff_announcements')
    .select(`${ANNOUNCEMENT_COLUMNS}, author:author_staff_id(full_name)`)
    .order('pinned', { ascending: false })
    .order('published_at', { ascending: false })
  if (error) throw new StaffDataError(error.message)
  return ((data ?? []) as unknown as (StaffAnnouncement & {
    author: { full_name: string } | null
  })[]).map(({ author, ...row }) => ({ ...row, author_name: author?.full_name ?? null }))
}

/* The live feed for non-leader staff via the migration-17 SECURITY DEFINER
   RPC — the only path that resolves author names for a guru (she cannot
   read other directory rows). Returns [] for non-staff callers. */
export async function listAnnouncementFeed(
  client: QueryClient
): Promise<StaffAnnouncementFeedItem[]> {
  if (!client.rpc) return []
  const { data, error } = await client.rpc('staff_announcements_feed')
  if (error) throw new StaffDataError(error.message)
  return (data ?? []) as StaffAnnouncementFeedItem[]
}

/* Board items for any session kind: leaders get the live window carved out
   of the full list (same data they manage), everyone else gets the RPC
   feed — both end in pinned-first board order. */
export async function listVisibleAnnouncements(
  client: QueryClient,
  leader: boolean
): Promise<StaffAnnouncementFeedItem[]> {
  if (!leader) return listAnnouncementFeed(client)
  const all = await listAllAnnouncements(client)
  return sortAnnouncements(all.filter((a) => announcementIsLive(a)))
}

/* ----------------------------------------------------------- daily recap */

/* All student attendance rows for one date across both sessions — RLS
   scopes this to the caller's rombels (guru) or the whole school
   (leaders). */
export async function listDayAttendance(
  client: QueryClient,
  date: string,
  limit = 2000
): Promise<StudentAttendanceRow[]> {
  const { data, error } = await client
    .from('attendance_entries')
    .select(ATTENDANCE_COLUMNS)
    .eq('attendance_date', date)
    .limit(limit)
  if (error) throw new StaffDataError(error.message)
  return (data ?? []) as StudentAttendanceRow[]
}

export async function countAcceptedStudents(client: QueryClient): Promise<number> {
  const { error, count } = await client
    .from('registrations')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'ACCEPTED')
  if (error) throw new StaffDataError(error.message)
  return count ?? 0
}

/* Today's recap for the leader dashboard — computed from rows the caller's
   RLS already allows (leaders see the whole school). A student recorded in
   more than one session counts once; the PAGI entry wins so an afternoon
   correction never double-counts. */
export async function getDailyRecap(
  client: QueryClient,
  date: string
): Promise<StaffDailyRecap> {
  const [staff, staffEntries, studentEntries, studentTotal] = await Promise.all([
    listStaffDirectory(client),
    listStaffAttendanceForDate(client, date),
    listDayAttendance(client, date),
    countAcceptedStudents(client),
  ])

  const activeStaff = staff.filter((s) => s.is_active)
  const staffByStatus = { HADIR: 0, SAKIT: 0, IZIN: 0, CUTI: 0 }
  const staffSeen = new Set<string>()
  for (const e of staffEntries) {
    if (!activeStaff.some((s) => s.id === e.staff_id) || staffSeen.has(e.staff_id)) continue
    staffSeen.add(e.staff_id)
    if (e.status in staffByStatus) staffByStatus[e.status] += 1
  }

  const studentByStatus = { HADIR: 0, SAKIT: 0, IZIN: 0, ALPA: 0 }
  const byStudent = new Map<string, StudentAttendanceRow>()
  for (const e of studentEntries) {
    const prev = byStudent.get(e.registration_id)
    if (!prev || (prev.session !== 'PAGI' && e.session === 'PAGI')) {
      byStudent.set(e.registration_id, e)
    }
  }
  for (const e of byStudent.values()) {
    if ((ATTENDANCE_STATUSES as readonly string[]).includes(e.status)) {
      studentByStatus[e.status as keyof typeof studentByStatus] += 1
    }
  }

  return {
    staffTotal: activeStaff.length,
    staffByStatus,
    staffUnrecorded: Math.max(0, activeStaff.length - staffSeen.size),
    studentTotal,
    studentByStatus,
    studentUnrecorded: Math.max(0, studentTotal - byStudent.size),
  }
}

/* ------------------------------------------------------ leave requests */

/* The exact column set granted to `authenticated` on leave_requests
   (migration 14) — keep in sync: anything else errors at PostgREST. */
const LEAVE_COLUMNS =
  'id, staff_id, kind, start_date, end_date, reason, attachment_url, ' +
  'status, decided_by, decided_at, decision_notes, created_at, updated_at'

/* Own history for the requester — RLS scopes this to her rows anyway; the
   explicit filter documents intent and keeps the service-role
   (admin-fallback) path honest too. */
export async function listMyLeaveRequests(
  client: QueryClient,
  staffId: string,
  limit = 30
): Promise<LeaveRequest[]> {
  const { data, error } = await client
    .from('leave_requests')
    .select(LEAVE_COLUMNS)
    .eq('staff_id', staffId)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw new StaffDataError(error.message)
  return (data ?? []) as unknown as LeaveRequest[]
}

/* The leader approval queue: PENDING requests oldest-first, joined to the
   requester's directory row for the name/position line. RLS guarantees the
   caller is a leader — a guru embedding staff:staff_id would resolve to
   NULL since she may only read her own directory row. */
export async function listLeaveQueue(client: QueryClient): Promise<LeaveRequestRow[]> {
  const { data, error } = await client
    .from('leave_requests')
    .select(`${LEAVE_COLUMNS}, staff:staff_id(full_name, position, role)`)
    .eq('status', 'PENDING')
    .order('created_at', { ascending: true })
    .limit(100)
  if (error) throw new StaffDataError(error.message)
  return ((data ?? []) as unknown as LeaveRequestRow[]).map((row) => ({
    ...row,
    decider: null,
  }))
}

/* Recently decided requests for the leader view — newest decisions first,
   with the decider's name via the second staff FK. */
export async function listDecidedLeaveRequests(
  client: QueryClient,
  limit = 15
): Promise<LeaveRequestRow[]> {
  const { data, error } = await client
    .from('leave_requests')
    .select(
      `${LEAVE_COLUMNS}, staff:staff_id(full_name, position, role), ` +
        `decider:decided_by(full_name)`
    )
    .neq('status', 'PENDING')
    .order('decided_at', { ascending: false })
    .limit(limit)
  if (error) throw new StaffDataError(error.message)
  return (data ?? []) as unknown as LeaveRequestRow[]
}
