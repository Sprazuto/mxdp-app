import type { SupabaseClient } from '@supabase/supabase-js'
import type { ParentActivity, ParentActivityView } from '@/types/activity'
import { childDisplayName } from '@/lib/registration-documents'
import { isMissingActivityTable } from '@/lib/admin/activities'
import { listLinkedRegistrations, ParentDataError } from './data'

/* Parent-facing activity feed — same auth pattern as parent/data.ts: reads
   run through the cookie-aware auth client as the `authenticated` role, and
   migration 08's RLS + column grant do the real scoping. The explicit
   link-first query below is belt-and-braces on top: even if the posts policy
   ever regressed, this code can never enumerate posts that do not target one
   of the caller's own linked registrations. parentUserId must come from
   auth.getUser() — never from request input. */

/* Exactly the columns migration 08 grants to `authenticated` — selecting
   created_by/updated_at would error at PostgREST. */
const PARENT_ACTIVITY_COLUMNS =
  'id, created_at, activity_date, title, body, status, published_at'

/* Cap on the feed — school-year sized, not a contract. */
const MAX_VISIBLE_ACTIVITIES = 100

type QueryClient = Pick<SupabaseClient, 'from'>

export async function listVisibleActivities(
  client: QueryClient,
  parentUserId: string
): Promise<ParentActivityView[]> {
  const linked = await listLinkedRegistrations(client, parentUserId)
  if (linked.length === 0) return []
  const linkedIds = linked.map((r) => r.id)
  const nameByRegistration = new Map(
    linked.map((r) => [
      r.id,
      childDisplayName(r.child_nickname, r.child_full_name),
    ])
  )

  // Only target rows pointing at the caller's own links — RLS on
  // activity_post_targets independently enforces the same restriction.
  const { data: targets, error: targetsError } = await client
    .from('activity_post_targets')
    .select('post_id, registration_id')
    .in('registration_id', linkedIds)
    .limit(MAX_VISIBLE_ACTIVITIES * 5)
  if (targetsError) {
    if (isMissingActivityTable(targetsError)) return []
    throw new ParentDataError(targetsError.message)
  }
  const postIds = [
    ...new Set((targets ?? []).map((t) => (t as { post_id: string }).post_id)),
  ]
  if (postIds.length === 0) return []

  const { data: posts, error: postsError } = await client
    .from('activity_posts')
    .select(PARENT_ACTIVITY_COLUMNS)
    .eq('status', 'PUBLISHED')
    .in('id', postIds)
    .order('activity_date', { ascending: false })
    .limit(MAX_VISIBLE_ACTIVITIES)
  if (postsError) {
    if (isMissingActivityTable(postsError)) return []
    throw new ParentDataError(postsError.message)
  }

  const childNamesByPost = new Map<string, string[]>()
  for (const t of (targets ?? []) as { post_id: string; registration_id: string }[]) {
    const name = nameByRegistration.get(t.registration_id)
    if (!name) continue
    const names = childNamesByPost.get(t.post_id) ?? []
    if (!names.includes(name)) names.push(name)
    childNamesByPost.set(t.post_id, names)
  }

  return ((posts ?? []) as ParentActivity[]).map((post) => ({
    ...post,
    childNames: childNamesByPost.get(post.id) ?? [],
  }))
}
