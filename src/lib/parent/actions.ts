'use server'

import { redirect } from 'next/navigation'
import { cookies, headers } from 'next/headers'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import {
  checkLoginRateLimit,
  checkRateLimitDistributed,
  getClientIpFromHeaders,
} from '@/lib/rate-limit'
import {
  PARENT_LOGIN_PATH,
  sanitizeParentNext,
  validateParentPassword,
} from './access'
import { getParentOnboardingState } from './auth'
import { ONBOARDING_GRANT_COOKIE } from './onboarding'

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

export interface ParentOnboardingState {
  error: string | null
}

/* Completes the admin-issued invite/recovery flow: sets the account's
   password. Requires BOTH an authenticated session AND the unexpired,
   user-bound grant cookie that only /auth/confirm can stamp — an ordinary
   sign-in session alone must never be enough to change a password. The
   grant is cleared on success and every OTHER session's refresh token is
   revoked on a best-effort basis (a signOut failure is logged, never
   silently claimed). The grant itself is bearer-until-expiry — clearing
   the cookie is the client's consumption; a server-side consumed-jti
   store would make it truly single-use but needs a table migration
   (deliberately not done — see onboarding.ts). */
export async function completeParentOnboarding(
  _prev: ParentOnboardingState,
  formData: FormData
): Promise<ParentOnboardingState> {
  const password = String(formData.get('password') ?? '')
  const confirm = String(formData.get('passwordConfirm') ?? '')
  const next = sanitizeParentNext(String(formData.get('next') ?? ''))
  if (!isSupabaseConfigured()) return { error: 'Layanan belum dikonfigurasi.' }

  const state = await getParentOnboardingState()
  if (state.kind !== 'ready') {
    // Generic but honest: the session is fine, the grant is not.
    return {
      error:
        'Sesi atur kata sandi tidak berlaku atau sudah kedaluwarsa. ' +
        'Minta tautan baru ke sekolah.',
    }
  }

  const policyError = validateParentPassword(password)
  if (policyError) return { error: policyError }
  if (password !== confirm) return { error: 'Konfirmasi kata sandi tidak sama.' }

  // Bound attempts per account — the grant already proves the link flow,
  // this only slows scripted abuse of the form itself.
  const throttle = await checkRateLimitDistributed(
    `pw-set:${state.user.id}`,
    10,
    10 * 60 * 1000
  )
  if (throttle.degraded) {
    console.warn('[parent-onboarding] distributed limiter unavailable; decision is instance-local only')
  }
  if (!throttle.allowed) {
    return { error: 'Terlalu banyak percobaan. Coba lagi dalam beberapa menit.' }
  }

  const supabase = await createSupabaseAuthClient()
  const { error } = await supabase.auth.updateUser({ password })
  if (error) {
    console.error('[parent-onboarding] updateUser failed:', error.message)
    return { error: 'Gagal menyimpan kata sandi. Coba lagi.' }
  }

  // Burn the grant cookie (bearer-until-expiry — clearing is the client-
  // side consumption), then revoke refresh tokens on every other session.
  // Best-effort: if the logout call fails the password still changed but
  // other sessions may persist — log it honestly, never claim a full
  // revocation that did not happen.
  const store = await cookies()
  store.delete(ONBOARDING_GRANT_COOKIE)
  const { error: signOutError } = await supabase.auth.signOut({ scope: 'others' })
  if (signOutError) {
    console.warn(
      '[parent-onboarding] signOut(others) failed — other sessions may persist:',
      signOutError.message
    )
  }
  redirect(next)
}
