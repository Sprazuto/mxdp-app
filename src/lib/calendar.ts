/* Kalender akademik & agenda kegiatan pure helpers — no next/* or supabase
   imports so the module stays unit-testable under plain `node --test` (same
   contract as ./staff/access.ts). The PostgREST/RPC readers live in
   ./calendar-data.ts. */
import type {
  CalendarAgendaItem,
  CalendarEventKind,
} from '../types/calendar.ts'
import { CALENDAR_EVENT_KINDS } from '../types/calendar.ts'

export const CALENDAR_COLUMNS =
  'id, title, kind, start_date, end_date, description, is_public, rombel_id'

export const CALENDAR_TITLE_MAX = 200
export const CALENDAR_DESCRIPTION_MAX = 5000

/* Pastel chip tone per event kind — the same mx-chip palette the rest of
   the public site uses. */
export const CALENDAR_KIND_TONE: Record<CalendarEventKind, string> = {
  LIBUR: 'mx-chip--pink',
  KEGIATAN: 'mx-chip--mint',
  UJIAN: 'mx-chip--peach',
  LAINNYA: 'mx-chip--sky',
}

export function isCalendarEventKind(value: unknown): value is CalendarEventKind {
  return (
    typeof value === 'string' &&
    (CALENDAR_EVENT_KINDS as readonly string[]).includes(value)
  )
}

/* "YYYY-MM-DD" — the shape PostgREST emits for DATE and <input type="date">
   produces. Strict: the calendar components must be real (no 2026-02-30). */
export function isCalendarDate(value: string | null | undefined): boolean {
  if (!value) return false
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!m) return false
  const [, y, mo, d] = m
  const date = new Date(`${y}-${mo}-${d}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return false
  return (
    date.getUTCFullYear() === Number(y) &&
    date.getUTCMonth() === Number(mo) - 1 &&
    date.getUTCDate() === Number(d)
  )
}

/* Local date → "YYYY-MM-DD" key so range math stays string-comparable —
   DATE columns compare correctly as ISO strings with no Date objects. */
export function calendarDateKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export type CalendarPhase = 'past' | 'ongoing' | 'upcoming'

/* Where an inclusive start_date..end_date event sits relative to today —
   string comparison is safe because both sides are ISO date keys. */
export function calendarPhase(
  event: { start_date: string; end_date: string },
  todayKey: string
): CalendarPhase {
  if (event.end_date < todayKey) return 'past'
  if (event.start_date > todayKey) return 'upcoming'
  return 'ongoing'
}

/* The "agenda mendatang" set the public site and dashboards show: entries
   that are still running or have not started, soonest first. Past entries
   drop off — the staff manage list keeps the full history. */
export function upcomingEvents<T extends { start_date: string; end_date: string }>(
  items: readonly T[],
  todayKey: string
): T[] {
  return items
    .filter((e) => e.end_date >= todayKey)
    .sort(
      (a, b) =>
        a.start_date.localeCompare(b.start_date) ||
        a.end_date.localeCompare(b.end_date) ||
        0
    )
}

/* Entries whose window covers today — surfaced above the upcoming list so
   parents and visitors see what is happening right now. */
export function ongoingEvents<T extends { start_date: string; end_date: string }>(
  items: readonly T[],
  todayKey: string
): T[] {
  return upcomingEvents(items, todayKey).filter(
    (e) => calendarPhase(e, todayKey) === 'ongoing'
  )
}

const DATE_FMT = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Jakarta',
})
const DATE_FMT_SHORT = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Asia/Jakarta',
})

/* "17 Agu 2026" / "9–13 Mar 2026" / "16 Mar – 27 Mar 2026" /
   "21 Des 2026 – 3 Jan 2027" — one compact label for the inclusive range.
   All wall-clock math pinned to WIB regardless of server timezone. */
export function formatEventDateRange(start: string, end: string): string {
  const s = new Date(`${start}T00:00:00+07:00`)
  const e = new Date(`${end || start}T00:00:00+07:00`)
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return '—'
  if (start === end || !end) return DATE_FMT.format(s)
  /* Day/month/year come from the ISO strings — the Date objects above are
     only for the month/year labels (WIB-pinned formatting). */
  const [sy, sm, sd] = start.split('-').map(Number)
  const [ey, em] = end.split('-').map(Number)
  if (sy === ey && sm === em) {
    /* "9–13 Mar 2026" — day numbers around an en dash, single month label. */
    return `${sd}–${DATE_FMT_SHORT.format(e)} ${ey}`
  }
  return sy === ey
    ? `${DATE_FMT_SHORT.format(s)} – ${DATE_FMT.format(e)}`
    : `${DATE_FMT.format(s)} – ${DATE_FMT.format(e)}`
}

/* Audience line under an entry: the rombel name for scoped events, "Semua
   rombel" for school-wide ones. Internal (is_public=false) marking is the
   list component's job — it knows whether the surface shows internals. */
export function audienceLabel(item: Pick<CalendarAgendaItem, 'rombel_name'>): string {
  return item.rombel_name ?? 'Semua rombel'
}
