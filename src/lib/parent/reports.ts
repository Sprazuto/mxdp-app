import type { SupabaseClient } from '@supabase/supabase-js'
import type { ParentProgressReport } from '@/types/report'
import { listLinkedRegistrationIds, ParentDataError } from './data'

/* Parent-facing progress reports — same auth pattern as parent/data.ts:
   reads run through the cookie-aware auth client as `authenticated`, and
   migration 16's RLS (PUBLISHED + linked-registration EXISTS) does the
   real scoping. The link-first query below is belt-and-braces on top: even
   if the policy ever regressed, this code still cannot enumerate reports
   for children not linked to the caller. parentUserId must come from
   auth.getUser() — never from request input. */

/* Exactly the columns /dasbor renders — inside the migration-16 grant set,
   so nothing here errors at PostgREST. */
const PARENT_REPORT_COLUMNS =
  'id, registration_id, period, aspects, notes, status, published_at'

/* Bound on rows pulled per dashboard render — far past a realistic TK
   report history, keeps the page payload small. */
const MAX_VISIBLE_REPORTS = 40

type QueryClient = Pick<SupabaseClient, 'from'>

/* A missing migration 16 surfaces as an empty feed, not a dashboard
   crash — same degrade strategy as the activities feed. */
function isMissingReportTable(error: { code?: string; message?: string }): boolean {
  return (
    error.code === '42P01' ||
    error.message?.includes('progress_reports') === true
  )
}

export async function listLinkedProgressReports(
  client: QueryClient,
  parentUserId: string
): Promise<ParentProgressReport[]> {
  const ids = await listLinkedRegistrationIds(client, parentUserId)
  if (ids.length === 0) return []
  const { data, error } = await client
    .from('progress_reports')
    .select(PARENT_REPORT_COLUMNS)
    .in('registration_id', ids)
    .eq('status', 'PUBLISHED')
    .order('published_at', { ascending: false })
    .limit(MAX_VISIBLE_REPORTS)
  if (error) {
    if (isMissingReportTable(error)) return []
    throw new ParentDataError(error.message)
  }
  return (data ?? []) as ParentProgressReport[]
}
