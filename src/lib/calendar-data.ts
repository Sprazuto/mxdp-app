/* Kalender akademik PostgREST/RPC readers — split from ./calendar.ts so that
   file keeps zero runtime imports (node --test can't resolve @/ aliases).

   Which client each surface passes:
   - /staf/agenda        staffDataClient(identity) — authenticated under RLS
                         for real staff rows, service role for the
                         admin-fallback account.
   - /dasbor             createSupabaseAuthClient() — the parent's own
                         `authenticated` session.
   - /agenda (public)    createSupabaseServerClient() — cookie-less `anon`.
   Migration-20 RLS does the scoping in every case; no app-side filter is
   needed (and none could widen it). */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { CalendarAgendaItem, CalendarEvent } from '@/types/calendar'
import { CALENDAR_COLUMNS } from './calendar'

export class CalendarDataError extends Error {}

type QueryClient = Pick<SupabaseClient, 'from'> & Partial<Pick<SupabaseClient, 'rpc'>>

/* Bound on rows pulled for one render — far past a school-year calendar,
   keeps payloads small. */
const MAX_EVENTS = 500

/* Direct table read for the staff manage surface — RLS resolves every row
   for active staff roles (and the service role bypasses for admin-fallback).
   The rombel embed follows each caller's rombel visibility: leaders get the
   name, a guru sees NULL for rombels she is not assigned to (migration-13
   policy) — the UI falls back to the bare scope label. */
export async function listCalendarEvents(
  client: QueryClient
): Promise<CalendarAgendaItem[]> {
  const { data, error } = await client
    .from('calendar_events')
    .select(`${CALENDAR_COLUMNS}, rombel:rombel_id(name)`)
    .order('start_date')
    .order('end_date')
    .order('title')
    .limit(MAX_EVENTS)
  if (error) throw new CalendarDataError(error.message)
  return ((data ?? []) as unknown as (CalendarEvent & {
    rombel: { name: string } | null
  })[]).map(({ rombel, ...row }) => ({ ...row, rombel_name: rombel?.name ?? null }))
}

/* The calendar_agenda() RPC — the read path for the public site (anon →
   public rows only) and the parent dashboard (authenticated → the relevant
   set). The function joins the rombel name that neither role may read
   through the rombel table itself. */
export async function listCalendarAgenda(
  client: QueryClient
): Promise<CalendarAgendaItem[]> {
  if (!client.rpc) return []
  const { data, error } = await client.rpc('calendar_agenda')
  if (error) throw new CalendarDataError(error.message)
  return (data ?? []) as CalendarAgendaItem[]
}
