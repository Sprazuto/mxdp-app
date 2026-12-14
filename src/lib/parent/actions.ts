'use server'

import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { checkLoginRateLimit, getClientIpFromHeaders } from '@/lib/rate-limit'
import { PARENT_LOGIN_PATH, sanitizeParentNext } from './access'

export interface ParentLoginState {
  error: string | null
}

/* Email+password sign-in for the parent portal. No signup path exists —
   accounts are created by the owner in Supabase Auth and linked to a
   registration by an admin, so this action only authenticates. The error
   is deliberately one string for every failure mode so the endpoint does
   not reveal whether an account exists. */
export async function signInParent(
  _prev: ParentLoginState,
  formData: FormData
): Promise<ParentLoginState> {
  const email = String(formData.get('email') ?? '').trim()
  const password = String(formData.get('password') ?? '')
  const next = sanitizeParentNext(String(formData.get('next') ?? ''))
  if (!email || !password) return { error: 'Email dan kata sandi wajib diisi.' }
  if (!isSupabaseConfigured()) return { error: 'Layanan belum dikonfigurasi.' }

  // App-level login throttle — GoTrue rate-limits /token by the serverless
  // egress IP, which does not isolate a brute-forcer. Keyed on the
  // normalized submitted email (hashed for the distributed store) plus the
  // trusted client IP; a denied attempt never reaches Supabase Auth.
  const throttle = await checkLoginRateLimit(
    email,
    getClientIpFromHeaders(await headers())
  )
  if (throttle.degraded) {
    console.warn('[parent-login] distributed login limiter unavailable; decision is instance-local only')
  }
  if (!throttle.allowed) {
    return { error: 'Terlalu banyak percobaan masuk. Coba lagi dalam beberapa menit.' }
  }

  const supabase = await createSupabaseAuthClient()
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) return { error: 'Email atau kata sandi salah.' }
  redirect(next)
}

export async function signOutParent(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseAuthClient()
    await supabase.auth.signOut()
  }
  redirect(PARENT_LOGIN_PATH)
}
