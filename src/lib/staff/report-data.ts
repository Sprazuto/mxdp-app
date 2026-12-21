import type { SupabaseClient } from '@supabase/supabase-js'
import { StaffDataError } from './data'
import type { ProgressReport } from '@/types/report'
import type { StaffMember } from '@/types/staff'

type QueryClient = Pick<SupabaseClient, 'from'>

/* Exactly the column set migration 16 grants to `authenticated` — audit
   columns and seed_tag stay service-role only; anything else errors at
   PostgREST. */
const REPORT_COLUMNS =
  'id, registration_id, rombel_id, staff_id, period, aspects, notes, ' +
  'status, published_at, created_at, updated_at'

/* Reports for one student, newest period first — the siswa detail page. */
export async function listReportsForStudent(
  client: QueryClient,
  registrationId: string,
  limit = 24
): Promise<ProgressReport[]> {
  const { data, error } = await client
    .from('progress_reports')
    .select(REPORT_COLUMNS)
    .eq('registration_id', registrationId)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw new StaffDataError(error.message)
  return ((data ?? []) as unknown as ProgressReport[])
}

/* registration_id → reports for a whole rombel roster — the kelas page
   joins these client-side; RLS already scopes rows to the caller's
   rombels. */
export async function listReportsForStudents(
  client: QueryClient,
  registrationIds: string[],
  limit = 500
): Promise<Map<string, ProgressReport[]>> {
  const map = new Map<string, ProgressReport[]>()
  if (registrationIds.length === 0) return map
  const { data, error } = await client
    .from('progress_reports')
    .select(REPORT_COLUMNS)
    .in('registration_id', registrationIds)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw new StaffDataError(error.message)
  for (const row of (data ?? []) as unknown as ProgressReport[]) {
    const list = map.get(row.registration_id) ?? []
    list.push(row)
    map.set(row.registration_id, list)
  }
  return map
}

/* Every report the caller may see, newest activity first — the leader
   index. RLS already scopes this: all rows for leaders, own rombels for
   guru (kept as a fallback surface; the guru index uses rombel cards). */
export async function listRecentReports(
  client: QueryClient,
  limit = 100
): Promise<ProgressReport[]> {
  const { data, error } = await client
    .from('progress_reports')
    .select(REPORT_COLUMNS)
    .order('updated_at', { ascending: false })
    .limit(limit)
  if (error) throw new StaffDataError(error.message)
  return ((data ?? []) as unknown as ProgressReport[])
}

export async function getReport(
  client: QueryClient,
  id: string
): Promise<ProgressReport | null> {
  const { data, error } = await client
    .from('progress_reports')
    .select(REPORT_COLUMNS)
    .eq('id', id)
    .maybeSingle()
  if (error) throw new StaffDataError(error.message)
  return (data as unknown as ProgressReport | null) ?? null
}

/* staff_id → full_name for report bylines. Under RLS a guru resolves only
   her own staff row (leaders resolve the whole directory), so names a
   caller may not see are simply omitted — never synthesized. */
export async function getStaffNameMap(
  client: QueryClient,
  staffIds: string[]
): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  if (staffIds.length === 0) return map
  const { data, error } = await client
    .from('staff')
    .select('id, full_name')
    .in('id', staffIds)
  if (error) throw new StaffDataError(error.message)
  for (const row of (data ?? []) as Pick<StaffMember, 'id' | 'full_name'>[]) {
    map.set(row.id, row.full_name)
  }
  return map
}

/* registration_id → child display name, for the leader report feed. RLS
   scopes the read (leaders: every row; guru: her rombels). */
export async function getStudentNameMap(
  client: QueryClient,
  registrationIds: string[]
): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  if (registrationIds.length === 0) return map
  const { data, error } = await client
    .from('registrations')
    .select('id, child_full_name, child_nickname')
    .in('id', registrationIds)
  if (error) throw new StaffDataError(error.message)
  for (const row of (data ?? []) as {
    id: string
    child_full_name: string
    child_nickname: string | null
  }[]) {
    map.set(row.id, row.child_nickname?.trim() || row.child_full_name)
  }
  return map
}

/* rombel_id → rombel name for feed rows; unreachable ids just stay absent. */
export async function getRombelNameMap(
  client: QueryClient,
  rombelIds: string[]
): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  if (rombelIds.length === 0) return map
  const { data, error } = await client
    .from('rombel')
    .select('id, name')
    .in('id', rombelIds)
  if (error) throw new StaffDataError(error.message)
  for (const row of (data ?? []) as { id: string; name: string }[]) {
    map.set(row.id, row.name)
  }
  return map
}
