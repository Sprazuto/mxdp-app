'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { requireAdmin } from './auth'
import { isAdminEmail } from './access'
import {
  AdminDataError,
  updateInquiryStatus,
  updateRegistrationStatus,
} from './data'
import type { InquiryStatus, RegistrationStatus } from '@/types/admin'

export interface LoginState {
  error: string | null
}

export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get('email') ?? '').trim()
  const password = String(formData.get('password') ?? '')
  if (!email || !password) return { error: 'Email dan kata sandi wajib diisi.' }
  if (!isSupabaseConfigured()) return { error: 'Layanan belum dikonfigurasi.' }

  const supabase = await createSupabaseAuthClient()
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) return { error: 'Email atau kata sandi salah.' }

  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user || !isAdminEmail(user.email)) {
    await supabase.auth.signOut()
    return { error: 'Akun ini tidak memiliki akses Panel Admin.' }
  }
  redirect('/admin')
}

export async function signOut(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseAuthClient()
    await supabase.auth.signOut()
  }
  redirect('/admin/login')
}

export interface UpdateStatusState {
  ok: boolean
  error: string | null
}

async function runStatusUpdate(
  update: () => Promise<void>,
  paths: string[]
): Promise<UpdateStatusState> {
  try {
    await update()
  } catch (e) {
    return {
      ok: false,
      error: e instanceof AdminDataError ? e.message : 'Gagal memperbarui status.',
    }
  }
  paths.forEach((p) => revalidatePath(p))
  return { ok: true, error: null }
}

export async function updateInquiryStatusAction(
  id: string,
  status: string
): Promise<UpdateStatusState> {
  await requireAdmin()
  return runStatusUpdate(
    () => updateInquiryStatus(createServiceRoleClient(), id, status as InquiryStatus),
    ['/admin/inquiries', `/admin/inquiries/${id}`]
  )
}

export async function updateRegistrationStatusAction(
  id: string,
  status: string
): Promise<UpdateStatusState> {
  await requireAdmin()
  return runStatusUpdate(
    () => updateRegistrationStatus(createServiceRoleClient(), id, status as RegistrationStatus),
    ['/admin/registrations', `/admin/registrations/${id}`]
  )
}
