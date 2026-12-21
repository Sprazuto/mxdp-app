/* Row shape mirrors supabase/migrations/15_teaching_schedules.sql
   column-for-column; keep in sync with the migration. */

/* ISO weekday within the school week: 1 = Senin … 5 = Jumat. */
export const SCHEDULE_DAYS = [1, 2, 3, 4, 5] as const
export type ScheduleDay = (typeof SCHEDULE_DAYS)[number]

export const SCHEDULE_DAY_LABELS: Record<ScheduleDay, string> = {
  1: 'Senin',
  2: 'Selasa',
  3: 'Rabu',
  4: 'Kamis',
  5: 'Jumat',
}

/* The column set granted to `authenticated` — audit columns and seed_tag
   stay service-role only (migration 15 grants). PostgREST returns TIME as
   "HH:MM:SS". */
export interface TeachingSchedule {
  id: string
  staff_id: string
  rombel_id: string
  day_of_week: ScheduleDay
  start_time: string
  end_time: string
  subject: string | null
}

/* One grid cell as the UI consumes it: the schedule row plus the display
   names resolved through the embeds (nullable — a guru's embed of another
   teacher's staff row is filtered out by migration-13 RLS). */
export interface ScheduleGridEntry extends TeachingSchedule {
  staff_name: string | null
  rombel_name: string | null
}
