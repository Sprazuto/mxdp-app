'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import type { SupabaseClient } from '@supabase/supabase-js'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/admin/access'
import { requireParent } from '@/lib/parent/auth'
import { requireStaff } from '@/lib/staff/auth'
import { staffDataClient } from '@/lib/staff/data'
import {
  decodeRecipient,
  validateMessageBody,
  validateThreadSubject,
} from './core'
import { getThreadDetail } from './data'

export interface MessageActionState {
  ok: boolean
  error: string | null
  message: string | null
}

const idle: MessageActionState = { ok: false, error: null, message: null }

/* ------------------------------------------------------------------ parent */

/* Start a new thread + first message. The INSERT runs as the caller's own
   session: migration-22 WITH CHECK forces parent_user_id to auth.uid(),
   the registration to be one of her admin-linked children, and the
   addressee to the school inbox / an ADMIN / a teacher of that child's
   rombel — the form's recipient list is only a convenience. */
export async function createParentThreadAction(
  _prev: MessageActionState,
  formData: FormData
): Promise<MessageActionState> {
  const user = await requireParent()
  if (!isSupabaseConfigured()) return { ...idle, error: 'Layanan belum dikonfigurasi.' }

  const recipient = decodeRecipient(String(formData.get('recipient') ?? ''))
  if (!recipient) return { ...idle, error: 'Tujuan pesan tidak valid.' }
  const subject = String(formData.get('subject') ?? '').trim()
  const body = String(formData.get('body') ?? '').trim()
  const subjectError = validateThreadSubject(subject)
  if (subjectError) return { ...idle, error: subjectError }
  const bodyError = validateMessageBody(body)
  if (bodyError) return { ...idle, error: bodyError }

  const supabase = await createSupabaseAuthClient()
  const { data: thread, error: threadError } = await supabase
    .from('message_threads')
    .insert({
      registration_id: recipient.registrationId,
      parent_user_id: user.id,
      staff_id: recipient.staffId,
      subject,
      created_by: user.id,
      updated_by: user.id,
    })
    .select('id')
    .single()
  if (threadError || !thread) {
    return { ...idle, error: 'Pesan tidak bisa dibuat — periksa tujuan dan anak yang dipilih.' }
  }
  const threadId = (thread as { id: string }).id
  const { error: msgError } = await supabase.from('messages').insert({
    thread_id: threadId,
    sender_role: 'PARENT',
    sender_user_id: user.id,
    sender_staff_id: null,
    body,
  })
  if (msgError) {
    return { ...idle, error: 'Pesan pertama gagal terkirim — coba kirim ulang di dalam percakapan.' }
  }
  revalidatePath('/dasbor')
  revalidatePath('/dasbor/pesan')
  redirect(`/dasbor/pesan/${threadId}`)
}

export async function replyParentMessageAction(
  _prev: MessageActionState,
  formData: FormData
): Promise<MessageActionState> {
  const user = await requireParent()
  if (!isSupabaseConfigured()) return { ...idle, error: 'Layanan belum dikonfigurasi.' }
  const threadId = String(formData.get('threadId') ?? '').trim()
  const body = String(formData.get('body') ?? '').trim()
  if (!isUuid(threadId)) return { ...idle, error: 'Percakapan tidak valid.' }
  const bodyError = validateMessageBody(body)
  if (bodyError) return { ...idle, error: bodyError }

  const supabase = await createSupabaseAuthClient()
  /* RLS already blocks invisible/CLOSED threads; this precheck exists only
     to return an honest Indonesian error instead of a generic insert
     failure. */
  const detail = await getThreadDetail(supabase, threadId)
  if (!detail) return { ...idle, error: 'Percakapan tidak ditemukan.' }
  if (detail.status !== 'OPEN') {
    return { ...idle, error: 'Percakapan sudah ditutup — buka kembali untuk membalas.' }
  }
  const { error } = await supabase.from('messages').insert({
    thread_id: threadId,
    sender_role: 'PARENT',
    sender_user_id: user.id,
    sender_staff_id: null,
    body,
  })
  if (error) return { ...idle, error: 'Pesan gagal terkirim. Coba lagi.' }
  revalidatePath('/dasbor')
  revalidatePath('/dasbor/pesan')
  revalidatePath(`/dasbor/pesan/${threadId}`)
  return { ok: true, error: null, message: 'Pesan terkirim.' }
}

/* ------------------------------------------------------------------- staff */

export async function replyStaffMessageAction(
  _prev: MessageActionState,
  formData: FormData
): Promise<MessageActionState> {
  const identity = await requireStaff()
  if (!isSupabaseConfigured()) return { ...idle, error: 'Layanan belum dikonfigurasi.' }
  const threadId = String(formData.get('threadId') ?? '').trim()
  const body = String(formData.get('body') ?? '').trim()
  if (!isUuid(threadId)) return { ...idle, error: 'Percakapan tidak valid.' }
  const bodyError = validateMessageBody(body)
  if (bodyError) return { ...idle, error: bodyError }

  const supabase = await staffDataClient(identity)
  const detail = await getThreadDetail(supabase, threadId)
  if (!detail) return { ...idle, error: 'Percakapan tidak ditemukan atau bukan wewenang Anda.' }
  if (detail.status !== 'OPEN') {
    return { ...idle, error: 'Percakapan sudah ditutup — buka kembali untuk membalas.' }
  }
  /* A real staff session writes through the auth client so the migration-22
     WITH CHECK proves sender_staff_id = current_staff_id(); the
     admin-fallback session (env allowlist, no staff row) writes through the
     service role with a NULL sender_staff_id — the row renders as 'Admin'. */
  const { error } = await supabase.from('messages').insert({
    thread_id: threadId,
    sender_role: 'STAFF',
    sender_user_id: identity.user.id,
    sender_staff_id: identity.staff?.id ?? null,
    body,
  })
  if (error) return { ...idle, error: 'Balasan gagal terkirim. Coba lagi.' }
  revalidatePath('/staf')
  revalidatePath('/staf/pesan')
  revalidatePath(`/staf/pesan/${threadId}`)
  return { ok: true, error: null, message: 'Balasan terkirim.' }
}

/* ------------------------------------------------- open/close (both sides) */

async function setThreadStatus(
  supabase: SupabaseClient,
  userId: string,
  threadId: string,
  status: 'OPEN' | 'CLOSED'
): Promise<MessageActionState> {
  const detail = await getThreadDetail(supabase, threadId)
  if (!detail) return { ...idle, error: 'Percakapan tidak ditemukan.' }
  const { error } = await supabase
    .from('message_threads')
    .update({ status, updated_at: new Date().toISOString(), updated_by: userId })
    .eq('id', threadId)
  if (error) return { ...idle, error: 'Status percakapan gagal diubah.' }
  return {
    ok: true,
    error: null,
    message: status === 'CLOSED' ? 'Percakapan ditutup.' : 'Percakapan dibuka kembali.',
  }
}

export async function parentSetThreadStatusAction(
  _prev: MessageActionState,
  formData: FormData
): Promise<MessageActionState> {
  const user = await requireParent()
  if (!isSupabaseConfigured()) return { ...idle, error: 'Layanan belum dikonfigurasi.' }
  const threadId = String(formData.get('threadId') ?? '').trim()
  const status = String(formData.get('status') ?? '')
  if (!isUuid(threadId)) return { ...idle, error: 'Percakapan tidak valid.' }
  if (status !== 'OPEN' && status !== 'CLOSED') return { ...idle, error: 'Status tidak dikenal.' }
  const supabase = await createSupabaseAuthClient()
  const result = await setThreadStatus(supabase, user.id, threadId, status)
  if (result.ok) {
    revalidatePath('/dasbor')
    revalidatePath('/dasbor/pesan')
    revalidatePath(`/dasbor/pesan/${threadId}`)
  }
  return result
}

export async function staffSetThreadStatusAction(
  _prev: MessageActionState,
  formData: FormData
): Promise<MessageActionState> {
  const identity = await requireStaff()
  if (!isSupabaseConfigured()) return { ...idle, error: 'Layanan belum dikonfigurasi.' }
  const threadId = String(formData.get('threadId') ?? '').trim()
  const status = String(formData.get('status') ?? '')
  if (!isUuid(threadId)) return { ...idle, error: 'Percakapan tidak valid.' }
  if (status !== 'OPEN' && status !== 'CLOSED') return { ...idle, error: 'Status tidak dikenal.' }
  const supabase = await staffDataClient(identity)
  const result = await setThreadStatus(supabase, identity.user.id, threadId, status)
  if (result.ok) {
    revalidatePath('/staf')
    revalidatePath('/staf/pesan')
    revalidatePath(`/staf/pesan/${threadId}`)
  }
  return result
}
