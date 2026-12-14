import type { SupabaseClient } from '@supabase/supabase-js'
import {
  ACTIVITY_STATUSES,
  type ActivityPost,
  type ActivityStatus,
} from '../../types/activity.ts'
import { isUuid, sanitizeSearch } from './access.ts'
import { AdminDataError } from './data.ts'

export const ACTIVITY_PAGE_SIZE = 20
export const ACTIVITY_TITLE_MAX = 120
export const ACTIVITY_BODY_MAX = 4000
/* Bound on how many registrations one post can target — far past a whole
   school's enrollment, keeps INSERT payloads and .in() lists small. */
export const ACTIVITY_MAX_TARGETS = 200
/* Bound for the target-picker read — same ceiling as MAX_LINKS_PER_PARENT
   reasoning in parent/data.ts: realistic scale, not a contract. */
export const TARGETABLE_REGISTRATIONS_MAX = 500

type QueryClient = Pick<SupabaseClient, 'from'>

export interface ActivityListQuery {
  status?: string
  search?: string
  page?: number
}

export interface ActivityListResult {
  rows: ActivityPost[]
  targetCounts: Record<string, number>
  total: number
  page: number
  pageSize: number
  pageCount: number
}

/* What an admin types into the authoring form, already normalized. */
export interface ActivityInput {
  activityDate: string
  title: string
  body: string
  status: ActivityStatus
  targets: string[]
}

export type ActivityValidation =
  | { ok: true; value: ActivityInput }
  | { ok: false; error: string }

/* Registration option for the admin's school-selected audience picker —
   the columns the picker renders plus the parent contact the post-publish
   WhatsApp notice links need. */
export interface TargetableRegistration {
  id: string
  registration_number: string
  child_full_name: string
  child_nickname: string | null
  program_applied: string
  parent_name: string
  parent_phone: string
}

/* Migration 10 may not be applied yet while this increment ships — a missing
   table must read as an empty state, not a crashed page. PostgREST reports
   PGRST205 ("not in the schema cache"), Postgres 42P01. */
export function isMissingActivityTable(error: {
  code?: string
  message: string
}): boolean {
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    (/activity_posts|activity_post_targets/.test(error.message) &&
      /not find|does not exist|schema cache/i.test(error.message))
  )
}

/* Real-calendar check: 2026-02-30 must not normalize into March. */
export function isValidActivityDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  )
}

/* Form → normalized input. Publishing REQUIRES at least one target: a
   published post with an empty audience is invisible to everyone and almost
   always an authoring mistake. Drafts may have no targets yet. */
export function validateActivityInput(raw: {
  activityDate?: unknown
  title?: unknown
  body?: unknown
  status?: unknown
  targets?: unknown
}): ActivityValidation {
  const activityDate = String(raw.activityDate ?? '').trim()
  if (!isValidActivityDate(activityDate)) {
    return { ok: false, error: 'Tanggal kegiatan tidak valid.' }
  }
  const title = String(raw.title ?? '').trim()
  if (title.length === 0 || title.length > ACTIVITY_TITLE_MAX) {
    return {
      ok: false,
      error: `Judul wajib diisi (maks. ${ACTIVITY_TITLE_MAX} karakter).`,
    }
  }
  const body = String(raw.body ?? '').trim()
  if (body.length === 0 || body.length > ACTIVITY_BODY_MAX) {
    return {
      ok: false,
      error: `Isi kegiatan wajib diisi (maks. ${ACTIVITY_BODY_MAX} karakter).`,
    }
  }
  const status = raw.status
  if (
    typeof status !== 'string' ||
    !(ACTIVITY_STATUSES as readonly string[]).includes(status)
  ) {
    return { ok: false, error: 'Status tidak dikenal.' }
  }
  const targetsRaw = Array.isArray(raw.targets) ? raw.targets : []
  const targets = [...new Set(targetsRaw.map((t) => String(t ?? '').trim()).filter(Boolean))]
  if (targets.length > ACTIVITY_MAX_TARGETS) {
    return { ok: false, error: `Sasaran maksimal ${ACTIVITY_MAX_TARGETS} pendaftaran.` }
  }
  if (targets.some((t) => !isUuid(t))) {
    return { ok: false, error: 'Sasaran pendaftaran tidak valid.' }
  }
  if (status === 'PUBLISHED' && targets.length === 0) {
    return {
      ok: false,
      error: 'Pilih minimal satu pendaftaran sasaran sebelum menerbitkan.',
    }
  }
  return {
    ok: true,
    value: { activityDate, title, body, status: status as ActivityStatus, targets },
  }
}

/* published_at stamps the FIRST publish only — unpublishing keeps it as an
   audit trail; a later re-publish does not rewrite history. */
export function resolvePublishedAt(
  status: ActivityStatus,
  existingPublishedAt: string | null,
  nowIso: string
): string | null {
  if (status !== 'PUBLISHED') return existingPublishedAt
  return existingPublishedAt ?? nowIso
}

const ACTIVITY_SEARCH_COLUMNS = ['title', 'body']

function filteredActivities(client: QueryClient, status: string | undefined, term: string) {
  let query = client
    .from('activity_posts')
    .select('*', { count: 'exact' })
    .order('activity_date', { ascending: false })
    .order('created_at', { ascending: false })
  if (status) query = query.eq('status', status)
  if (term) {
    query = query.or(
      ACTIVITY_SEARCH_COLUMNS.map((c) => `${c}.ilike.%${term}%`).join(',')
    )
  }
  return query
}

export async function listActivityPosts(
  client: QueryClient,
  { status, search, page = 1 }: ActivityListQuery,
  pageSize = ACTIVITY_PAGE_SIZE
): Promise<ActivityListResult> {
  const term = sanitizeSearch(search ?? '')
  const fetchRange = async (p: number) => {
    const from = (p - 1) * pageSize
    const { data, error, count } = await filteredActivities(client, status, term).range(
      from,
      from + pageSize - 1
    )
    if (error) throw new AdminDataError(error.message)
    return { rows: (data ?? []) as ActivityPost[], total: count ?? 0 }
  }
  let { rows, total } = await fetchRange(page)
  let pageCount = Math.max(1, Math.ceil(total / pageSize))
  let resolvedPage = page
  if (page > pageCount) {
    resolvedPage = pageCount
    const again = await fetchRange(pageCount)
    rows = again.rows
    total = again.total
    pageCount = Math.max(1, Math.ceil(again.total / pageSize))
  }

  const targetCounts: Record<string, number> = {}
  if (rows.length > 0) {
    const { data: targets, error } = await client
      .from('activity_post_targets')
      .select('post_id')
      .in(
        'post_id',
        rows.map((r) => r.id)
      )
    if (error) throw new AdminDataError(error.message)
    for (const t of (targets ?? []) as { post_id: string }[]) {
      targetCounts[t.post_id] = (targetCounts[t.post_id] ?? 0) + 1
    }
  }

  return { rows, targetCounts, total, page: resolvedPage, pageSize, pageCount }
}

/* Cheap existence probe for pages that must render an honest "migration not
   applied" state before the first activity row exists — one row-less read. */
export async function isActivitySchemaAvailable(
  client: QueryClient
): Promise<boolean> {
  const { error } = await client
    .from('activity_posts')
    .select('id', { count: 'exact', head: true })
  if (!error) return true
  if (isMissingActivityTable(error)) return false
  throw new AdminDataError(error.message)
}

export async function getActivityPost(
  client: QueryClient,
  id: string
): Promise<ActivityPost | null> {
  const { data, error } = await client
    .from('activity_posts')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw new AdminDataError(error.message)
  return (data as ActivityPost | null) ?? null
}

export async function listActivityTargetIds(
  client: QueryClient,
  postId: string
): Promise<string[]> {
  const { data, error } = await client
    .from('activity_post_targets')
    .select('registration_id')
    .eq('post_id', postId)
    .order('registration_id', { ascending: true })
  if (error) throw new AdminDataError(error.message)
  return (data ?? []).map((t) => (t as { registration_id: string }).registration_id)
}

/* Every registration is a legal target — the audience is a school decision,
   not tied to whether a parent account is already linked. Parents only ever
   READ posts through their links, so targeting an unlinked registration is
   harmless (it becomes visible when a link is made later). */
export async function listTargetableRegistrations(
  client: QueryClient
): Promise<TargetableRegistration[]> {
  const { data, error } = await client
    .from('registrations')
    .select('id, registration_number, child_full_name, child_nickname, program_applied, parent_name, parent_phone')
    .order('created_at', { ascending: false })
    .limit(TARGETABLE_REGISTRATIONS_MAX)
  if (error) throw new AdminDataError(error.message)
  return (data ?? []) as TargetableRegistration[]
}

/* All target ids must resolve to real registrations before write — the FK
   would also reject, but a count check turns a typo'd/fabricated id into a
   clean form error instead of a 23503 bubble-up. */
export async function verifyTargetRegistrations(
  client: QueryClient,
  targets: string[]
): Promise<void> {
  if (targets.length === 0) return
  const { count, error } = await client
    .from('registrations')
    .select('id', { count: 'exact', head: true })
    .in('id', targets)
  if (error) throw new AdminDataError(error.message)
  if ((count ?? 0) !== targets.length) {
    throw new AdminDataError('Sebagian pendaftaran sasaran tidak ditemukan.')
  }
}

/* Upsert-then-prune keeps the change monotonic: a published post never
   passes through a zero-target state mid-save (insert-only then delete
   extras), which a delete-first ordering would briefly produce. */
export async function setActivityTargets(
  client: QueryClient,
  postId: string,
  registrationIds: string[]
): Promise<void> {
  if (registrationIds.length > 0) {
    const { error } = await client.from('activity_post_targets').upsert(
      registrationIds.map((registration_id) => ({
        post_id: postId,
        registration_id,
      })),
      { onConflict: 'post_id,registration_id', ignoreDuplicates: true }
    )
    if (error) throw new AdminDataError(error.message)
  }
  let del = client.from('activity_post_targets').delete().eq('post_id', postId)
  if (registrationIds.length > 0) {
    del = del.not('registration_id', 'in', `(${registrationIds.join(',')})`)
  }
  const { error } = await del
  if (error) throw new AdminDataError(error.message)
}

export async function createActivityPost(
  client: QueryClient,
  input: ActivityInput,
  authorUserId: string,
  nowIso: string
): Promise<ActivityPost> {
  await verifyTargetRegistrations(client, input.targets)
  const { data, error } = await client
    .from('activity_posts')
    .insert({
      activity_date: input.activityDate,
      title: input.title,
      body: input.body,
      status: input.status,
      published_at: resolvePublishedAt(input.status, null, nowIso),
      created_by: authorUserId,
    })
    .select()
    .single()
  if (error) throw new AdminDataError(error.message)
  const post = data as ActivityPost
  await setActivityTargets(client, post.id, input.targets)
  return post
}

export async function updateActivityPost(
  client: QueryClient,
  id: string,
  input: ActivityInput,
  existing: ActivityPost,
  nowIso: string
): Promise<void> {
  await verifyTargetRegistrations(client, input.targets)
  const { error } = await client
    .from('activity_posts')
    .update({
      activity_date: input.activityDate,
      title: input.title,
      body: input.body,
      status: input.status,
      published_at: resolvePublishedAt(input.status, existing.published_at, nowIso),
      updated_at: nowIso,
    })
    .eq('id', id)
  if (error) throw new AdminDataError(error.message)
  await setActivityTargets(client, id, input.targets)
}

export async function deleteActivityPost(
  client: QueryClient,
  id: string
): Promise<void> {
  // ON DELETE CASCADE removes the post's targets with it.
  const { error } = await client.from('activity_posts').delete().eq('id', id)
  if (error) throw new AdminDataError(error.message)
}
