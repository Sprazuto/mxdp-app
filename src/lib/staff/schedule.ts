/* Jadwal mengajar pure helpers — no next/* or supabase imports so the
   module stays unit-testable under plain `node --test` (same contract as
   ./access.ts). The PostgREST readers live in ./schedule-data.ts. */
import type { TeachingSchedule } from '../../types/teaching-schedule.ts'
import { SCHEDULE_DAYS } from '../../types/teaching-schedule.ts'
import type { ScheduleDay } from '../../types/teaching-schedule.ts'

export const SCHEDULE_COLUMNS =
  'id, staff_id, rombel_id, day_of_week, start_time, end_time, subject'

/* HH:MM[:SS] within a day — the shape PostgREST accepts for TIME columns
   and what <input type="time"> emits. */
export function isScheduleTime(value: string | null | undefined): boolean {
  if (!value) return false
  const m = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim())
  if (!m) return false
  const h = Number(m[1])
  const min = Number(m[2])
  const s = m[3] === undefined ? 0 : Number(m[3])
  return h <= 23 && min <= 59 && s <= 59
}

/* "HH:MM:SS" (PostgREST) or "HH:MM" (form) → "HH:MM" for compact chips. */
export function shortTime(value: string | null | undefined): string {
  if (!value) return '—'
  const m = /^(\d{2}:\d{2})(?::\d{2})?$/.exec(value.trim())
  return m ? m[1] : '—'
}

export function formatScheduleRange(start: string, end: string): string {
  return `${shortTime(start)}–${shortTime(end)}`
}

export function isScheduleDay(value: unknown): value is ScheduleDay {
  return (
    typeof value === 'number' &&
    (SCHEDULE_DAYS as readonly number[]).includes(value)
  )
}

export function sortSchedules<T extends Pick<TeachingSchedule, 'day_of_week' | 'start_time' | 'end_time'>>(
  entries: readonly T[]
): T[] {
  return [...entries].sort(
    (a, b) =>
      a.day_of_week - b.day_of_week ||
      a.start_time.localeCompare(b.start_time) ||
      a.end_time.localeCompare(b.end_time)
  )
}

/* Entries bucketed per weekday for the grid — every day key is present so
   the board always renders five columns. */
export function buildWeekGrid<T extends Pick<TeachingSchedule, 'day_of_week' | 'start_time' | 'end_time'>>(
  entries: readonly T[]
): Map<ScheduleDay, T[]> {
  const grid = new Map<ScheduleDay, T[]>(
    SCHEDULE_DAYS.map((d) => [d, []])
  )
  for (const entry of sortSchedules(entries)) {
    if (isScheduleDay(entry.day_of_week)) grid.get(entry.day_of_week)!.push(entry)
  }
  return grid
}

export interface ScheduleConflict {
  id: string
  kind: 'staff' | 'rombel'
}

/* Client-side mirror of the migration-15 trigger — used only to pre-warn
   in the form; the database check stays the real boundary. Half-open
   ranges: back-to-back slots never clash. */
export function findScheduleConflict(
  entries: readonly TeachingSchedule[],
  candidate: Pick<TeachingSchedule, 'staff_id' | 'rombel_id' | 'day_of_week' | 'start_time' | 'end_time'>,
  ignoreId?: string
): ScheduleConflict | null {
  for (const e of entries) {
    if (e.id === ignoreId) continue
    if (e.day_of_week !== candidate.day_of_week) continue
    if (!(e.start_time < candidate.end_time && candidate.start_time < e.end_time)) continue
    if (e.rombel_id === candidate.rombel_id) return { id: e.id, kind: 'rombel' }
    if (e.staff_id === candidate.staff_id) return { id: e.id, kind: 'staff' }
  }
  return null
}
