import type { SupabaseClient } from '@supabase/supabase-js'
import type { LinkedAttendanceEntry, LinkedRegistration } from '@/types/parent'

export class ParentDataError extends Error {}

/* A parent's portal reads run through the cookie-aware auth client
   (createSupabaseAuthClient) as the `authenticated` role — RLS plus the
   migration-07 column grant do the scoping. The explicit
   parent_user_id filter below is belt-and-braces on top of the RLS
   "Parents read own registration links" policy: even if the policy ever
   regressed, this query still cannot enumerate other parents' links.
   parentUserId must always come from auth.getUser() — never from
   request input. */
const LINKED_COLUMNS =
  'id, created_at, registration_number, child_full_name, child_nickname, program_applied, status'

/* Bound on how many links one account resolves — far past any realistic
   family size, keeps the .in() list small. */
const MAX_LINKS_PER_PARENT = 50

type QueryClient = Pick<SupabaseClient, 'from'>

export async function listLinkedRegistrationIds(
  client: QueryClient,
  parentUserId: string
): Promise<string[]> {
  const { data, error } = await client
    .from('registration_parents')
    .select('registration_id')
    .eq('parent_user_id', parentUserId)
    .limit(MAX_LINKS_PER_PARENT)
  if (error) throw new ParentDataError(error.message)
  return (data ?? []).map((row) => (row as { registration_id: string }).registration_id)
}

export async function listLinkedRegistrations(
  client: QueryClient,
  parentUserId: string
): Promise<LinkedRegistration[]> {
  const ids = await listLinkedRegistrationIds(client, parentUserId)
  if (ids.length === 0) return []
  const { data, error } = await client
    .from('registrations')
    .select(LINKED_COLUMNS)
    .in('id', ids)
    .order('created_at', { ascending: false })
  if (error) throw new ParentDataError(error.message)
  return (data ?? []) as LinkedRegistration[]
}

/* Exactly the migration-08 column grant for the `authenticated` role on
   public.attendance_entries — anything else errors at PostgREST, and the
   audit columns stay service-role only. Read-only: parents have no
   INSERT/UPDATE/DELETE grant or policy on the table. */
const ATTENDANCE_COLUMNS =
  'id, registration_id, attendance_date, session, status, notes'

/* Bound on rows pulled for one dashboard render across all linked children
   — far past realistic per-child history for a TK term, keeps the page
   payload bounded. */
const MAX_ATTENDANCE_ROWS = 100

/* Same scoping as listLinkedRegistrations: the .in() filter mirrors the RLS
   EXISTS on registration_parents, so even a policy regression cannot turn
   this read into cross-parent enumeration. */
export async function listLinkedAttendance(
  client: QueryClient,
  parentUserId: string
): Promise<LinkedAttendanceEntry[]> {
  const ids = await listLinkedRegistrationIds(client, parentUserId)
  if (ids.length === 0) return []
  const { data, error } = await client
    .from('attendance_entries')
    .select(ATTENDANCE_COLUMNS)
    .in('registration_id', ids)
    .order('attendance_date', { ascending: false })
    .order('session', { ascending: true })
    .limit(MAX_ATTENDANCE_ROWS)
  if (error) throw new ParentDataError(error.message)
  return (data ?? []) as LinkedAttendanceEntry[]
}
