import type { SupabaseClient, User } from '@supabase/supabase-js'
import type { LinkedParentView } from '../../types/parent.ts'
import { AdminDataError } from './data.ts'

/* Admin-controlled parent↔registration linking helpers. Links are the only
   way a parent account gains visibility of a registration (migration 07) —
   they are created here, by an allowlisted admin, never by a parent. */

type QueryClient = Pick<SupabaseClient, 'from'>

/* Exact, case-insensitive email match against auth users — fuzzy matching
   could link the wrong account and hand a stranger a child's registration. */
export function pickAuthUserByEmail(
  users: ReadonlyArray<Pick<User, 'id'> & { email?: string | null }>,
  email: string
): (Pick<User, 'id'> & { email?: string | null }) | null {
  const needle = email.trim().toLowerCase()
  if (!needle) return null
  return users.find((u) => u.email?.trim().toLowerCase() === needle) ?? null
}

/* auth.admin.listUsers has no email filter, so we scan bounded pages.
   5 pages × 100 covers 500 auth users — well past current scale. A scan
   that hits the bound while more users may exist is reported 'incomplete',
   never 'none': telling the admin "not found" then would invite creating
   a duplicate account — the exact ambiguity this lookup exists to avoid. */
const LIST_USERS_MAX_PAGES = 5
const LIST_USERS_PAGE_SIZE = 100

export type AuthUserLookup =
  | { kind: 'unique'; user: User }
  | { kind: 'none' }
  /* >1 DISTINCT auth users share the email — auth.users.email is not
     guaranteed unique (manual admin creation, mixed providers). Linking
     any first match could hand a stranger a child's registration, so the
     caller must refuse and fall back to explicit User-ID linking. */
  | { kind: 'ambiguous'; count: number }
  | { kind: 'incomplete' }

export async function findAuthUserByEmail(
  client: SupabaseClient,
  email: string
): Promise<AuthUserLookup> {
  const needle = email.trim().toLowerCase()
  const matches = new Map<string, User>()
  let scanned = 0
  let complete = false
  for (let page = 1; page <= LIST_USERS_MAX_PAGES; page++) {
    const { data, error } = await client.auth.admin.listUsers({
      page,
      perPage: LIST_USERS_PAGE_SIZE,
    })
    if (error) throw new AdminDataError(error.message)
    const users = data?.users ?? []
    scanned += users.length
    for (const user of users) {
      if (user.email?.trim().toLowerCase() === needle && !matches.has(user.id)) {
        matches.set(user.id, user as User)
      }
    }
    // A second distinct match is definitive — refuse without scanning on.
    if (matches.size > 1) return { kind: 'ambiguous', count: matches.size }
    // supabase-js surfaces GoTrue's x-total-count/link headers as
    // data.{total,nextPage,lastPage} — all ZERO when the headers are
    // absent, so a zero/empty metadata set is "unknown", not "done".
    const total = typeof data?.total === 'number' && data.total > 0 ? data.total : null
    const nextPage = typeof data?.nextPage === 'number' ? data.nextPage : null
    const moreMayExist =
      nextPage !== null
        ? true
        : total !== null
          ? scanned < total
          : users.length === LIST_USERS_PAGE_SIZE
    if (!moreMayExist) {
      complete = true
      break
    }
    // One match so far does NOT allow an early exit — a duplicate could
    // still sit on an unscanned page, so keep going until the bound.
  }
  if (matches.size > 1) return { kind: 'ambiguous', count: matches.size }
  if (!complete) return { kind: 'incomplete' }
  const found = [...matches.values()]
  if (found.length === 0) return { kind: 'none' }
  return { kind: 'unique', user: found[0] }
}

export async function linkParentToRegistration(
  client: QueryClient,
  registrationId: string,
  parentUserId: string,
  linkedBy: string
): Promise<void> {
  const { error } = await client.from('registration_parents').upsert(
    {
      registration_id: registrationId,
      parent_user_id: parentUserId,
      linked_by: linkedBy,
    },
    { onConflict: 'registration_id,parent_user_id', ignoreDuplicates: true }
  )
  if (error) throw new AdminDataError(error.message)
}

export async function unlinkParentFromRegistration(
  client: QueryClient,
  registrationId: string,
  parentUserId: string
): Promise<void> {
  const { error } = await client
    .from('registration_parents')
    .delete()
    .eq('registration_id', registrationId)
    .eq('parent_user_id', parentUserId)
  if (error) throw new AdminDataError(error.message)
}

/* Links with each auth user's email resolved for display. The email lookup
   is per-link and best-effort: a deleted auth user still shows as linked
   (with a null email) rather than hiding the link from the admin. */
export async function listLinkedParents(
  client: SupabaseClient,
  registrationId: string
): Promise<LinkedParentView[]> {
  const { data, error } = await client
    .from('registration_parents')
    .select('parent_user_id, linked_at')
    .eq('registration_id', registrationId)
    .order('linked_at', { ascending: true })
  if (error) throw new AdminDataError(error.message)
  const rows = (data ?? []) as { parent_user_id: string; linked_at: string }[]
  return Promise.all(
    rows.map(async (row) => {
      const { data: userData, error: userError } = await client.auth.admin.getUserById(
        row.parent_user_id
      )
      if (userError) {
        console.warn(
          `[admin] could not resolve auth user ${row.parent_user_id}:`,
          userError.message
        )
      }
      return {
        parentUserId: row.parent_user_id,
        email: userData?.user?.email ?? null,
        linkedAt: row.linked_at,
      }
    })
  )
}
