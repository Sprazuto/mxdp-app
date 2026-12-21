/* Row shape mirrors supabase/migrations/20_calendar_events.sql
   column-for-column; keep in sync with the migration. */

export const CALENDAR_EVENT_KINDS = ['LIBUR', 'KEGIATAN', 'UJIAN', 'LAINNYA'] as const
export type CalendarEventKind = (typeof CALENDAR_EVENT_KINDS)[number]

export const CALENDAR_EVENT_KIND_LABELS: Record<CalendarEventKind, string> = {
  LIBUR: 'Libur',
  KEGIATAN: 'Kegiatan',
  UJIAN: 'Ujian',
  LAINNYA: 'Lainnya',
}

/* The column set granted to `authenticated` and `anon` — audit columns and
   seed_tag stay service-role only (migration 20 grants). PostgREST returns
   DATE as "YYYY-MM-DD". */
export interface CalendarEvent {
  id: string
  title: string
  kind: CalendarEventKind
  start_date: string
  end_date: string
  description: string | null
  is_public: boolean
  rombel_id: string | null
}

/* Display row as the surfaces consume it: the event plus the rombel name.
   The name resolves through the calendar_agenda() RPC (anon/parents hold no
   rombel grant) or the staff rombel embed (NULL when the caller may not read
   that rombel row — e.g. a guru looking at another rombel's entry). */
export interface CalendarAgendaItem extends CalendarEvent {
  rombel_name: string | null
}
