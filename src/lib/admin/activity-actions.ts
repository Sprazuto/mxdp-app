'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { requireAdmin } from './auth'
import { isUuid } from './access'
import { AdminDataError } from './data'
import {
  createActivityPost,
  deleteActivityPost,
  getActivityPost,
  updateActivityPost,
  validateActivityInput,
} from './activities'

export interface ActivityFormState {
  ok: boolean
  error: string | null
}

const formError = (error: string): ActivityFormState => ({ ok: false, error })

const actionError = (e: unknown, fallback: string): string =>
  e instanceof AdminDataError ? e.message : fallback

/* Server-side re-validation of the authoring form — the client component's
   checks are UX only; everything below runs after requireAdmin() and writes
   through the service role, the ONLY path that can create or change posts. */
export async function saveActivityAction(
  _prev: ActivityFormState,
  formData: FormData
): Promise<ActivityFormState> {
  const admin = await requireAdmin()
  const id = String(formData.get('id') ?? '').trim()
  const targets = formData
    .getAll('targets')
    .map((t) => String(t ?? '').trim())
    .filter(Boolean)

  const validated = validateActivityInput({
    activityDate: formData.get('activityDate'),
    title: formData.get('title'),
    body: formData.get('body'),
    status: formData.get('status'),
    targets,
  })
  if (!validated.ok) return formError(validated.error)

  const client = createServiceRoleClient()
  const nowIso = new Date().toISOString()

  if (!id) {
    let post
    try {
      post = await createActivityPost(client, validated.value, admin.id, nowIso)
    } catch (e) {
      return formError(actionError(e, 'Gagal menyimpan kegiatan.'))
    }
    revalidatePath('/admin/activities')
    redirect(`/admin/activities/${post.id}`)
  }

  if (!isUuid(id)) return formError('Kegiatan tidak valid.')
  let existing
  try {
    existing = await getActivityPost(client, id)
  } catch (e) {
    return formError(actionError(e, 'Gagal memuat kegiatan.'))
  }
  if (!existing) return formError('Kegiatan tidak ditemukan.')
  try {
    await updateActivityPost(client, id, validated.value, existing, nowIso)
  } catch (e) {
    return formError(actionError(e, 'Gagal menyimpan kegiatan.'))
  }
  revalidatePath('/admin/activities')
  revalidatePath(`/admin/activities/${id}`)
  return { ok: true, error: null }
}

export interface ActivityDeleteState {
  ok: boolean
  error: string | null
}

/* Permanent delete — targets go with the post via ON DELETE CASCADE. The
   client component asks for explicit confirmation before calling this. */
export async function deleteActivityAction(
  id: string
): Promise<ActivityDeleteState> {
  await requireAdmin()
  if (!isUuid(id)) return { ok: false, error: 'Kegiatan tidak valid.' }
  try {
    await deleteActivityPost(createServiceRoleClient(), id)
  } catch (e) {
    return { ok: false, error: actionError(e, 'Gagal menghapus kegiatan.') }
  }
  revalidatePath('/admin/activities')
  revalidatePath(`/admin/activities/${id}`)
  return { ok: true, error: null }
}
