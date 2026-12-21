/* Jadwal mengajar PostgREST readers — split from ./schedule.ts so that file
   keeps zero runtime imports (node --test can't resolve @/ aliases). */
import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  ScheduleGridEntry,
  TeachingSchedule,
} from '@/types/teaching-schedule'
import { SCHEDULE_COLUMNS } from './schedule'
import { StaffDataError } from './data'

type QueryClient = Pick<SupabaseClient, 'from'>

const SCHEDULE_SELECT =
  `${SCHEDULE_COLUMNS}, ` +
  'staff:staff_id(full_name), rombel:rombel_id(name)'

type RawScheduleRow = TeachingSchedule & {
  staff: { full_name: string } | null
  rombel: { name: string } | null
}

function toGridEntry(row: RawScheduleRow): ScheduleGridEntry {
  return {
    id: row.id,
    staff_id: row.staff_id,
    rombel_id: row.rombel_id,
    day_of_week: row.day_of_week,
    start_time: row.start_time,
    end_time: row.end_time,
    subject: row.subject,
    /* Embeds pass through migration-13 RLS: a guru reading a colleague's
       slot resolves rombel but gets a null staff row — name stays '—'. */
    staff_name: row.staff?.full_name ?? null,
    rombel_name: row.rombel?.name ?? null,
  }
}

/* Every schedule row the caller may see — RLS scopes it already (leaders:
   all; guru: own + her rombels'). */
export async function listSchedules(
  client: QueryClient,
  { rombelId, staffId }: { rombelId?: string; staffId?: string } = {}
): Promise<ScheduleGridEntry[]> {
  let query = client
    .from('teaching_schedules')
    .select(SCHEDULE_SELECT)
    .order('day_of_week')
    .order('start_time')
    .limit(1000)
  if (rombelId) query = query.eq('rombel_id', rombelId)
  if (staffId) query = query.eq('staff_id', staffId)
  const { data, error } = await query
  if (error) throw new StaffDataError(error.message)
  return ((data ?? []) as unknown as RawScheduleRow[]).map(toGridEntry)
}
