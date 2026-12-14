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
   5 pages × 100 covers 500 auth users — well past current scale; if a
   deploy outgrows it, linking can also be done by SQL on
   registration_parents. */
const LIST_USERS_MAX_PAGES = 5
const LIST_USERS_PAGE_SIZE = 100

export async function findAuthUserByEmail(
  client: SupabaseClient,
  email: string
): Promise<User | null> {
  for (let page = 1; page <= LIST_USERS_MAX_PAGES; page++) {
    const { data, error } = await client.auth.admin.listUsers({
      page,
      perPage: LIST_USERS_PAGE_SIZE,
    })
    if (error) throw new AdminDataError(error.message)
    const users = data?.users ?? []
    const match = pickAuthUserByEmail(users, email)
    if (match) return match as User
    if (users.length < LIST_USERS_PAGE_SIZE) return null
  }
  return null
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
