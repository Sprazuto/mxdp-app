import { cache } from 'react'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import type { User } from '@supabase/supabase-js'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { PARENT_DASHBOARD_PATH, PARENT_LOGIN_PATH } from './access'
import {
  ONBOARDING_GRANT_COOKIE,
  verifyOnboardingGrant,
} from './onboarding'

export type ParentSession = { kind: 'user'; user: User } | { kind: 'anonymous' }

/* Any authenticated Supabase user is a valid parent session — portal
   visibility is decided per-row by registration_parents links (RLS), not by
   a role claim. Deduped per request like getAdminSession. */
export const getParentSession = cache(async (): Promise<ParentSession> => {
  if (!isSupabaseConfigured()) return { kind: 'anonymous' }
  const supabase = await createSupabaseAuthClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { kind: 'anonymous' }
  return { kind: 'user', user }
})

/* The real authorization boundary for the parent portal — every parent page
   calls this before reading linked data; proxy.ts is only an optimistic
   gate. Fails closed to the login page with a sanitized return target. */
export async function requireParent(): Promise<User> {
  const session = await getParentSession()
  if (session.kind === 'user') return session.user
  redirect(`${PARENT_LOGIN_PATH}?next=${PARENT_DASHBOARD_PATH}`)
}

export type ParentOnboardingState =
  | { kind: 'anonymous' }
  /* Session + valid invite/recovery grant — allowed to set a password. */
  | { kind: 'ready'; user: User }
  /* Signed in but no valid grant (never had one, expired, or for another
     user). Set-password stays closed; the parent needs a fresh admin link. */
  | { kind: 'expired'; user: User }

/* The gate behind "set password requires the invite/recovery flow, not just
   any session". updateUser() would happily change the password under an
   ordinary login session, so this check is the whole defense against a
   stolen session becoming a full account takeover: only /auth/confirm —
   after GoTrue accepted a single-use invite/recovery token — can stamp the
   signed, user-bound, expiring grant cookie it verifies. */
export const getParentOnboardingState = cache(
  async (): Promise<ParentOnboardingState> => {
    const session = await getParentSession()
    if (session.kind !== 'user') return { kind: 'anonymous' }
    const secret = process.env.SUPABASE_SERVICE_ROLE_KEY
    const store = await cookies()
    const raw = store.get(ONBOARDING_GRANT_COOKIE)?.value
    const ok = secret
      ? verifyOnboardingGrant(raw, session.user.id, secret, Math.floor(Date.now() / 1000))
      : false
    return ok
      ? { kind: 'ready', user: session.user }
      : { kind: 'expired', user: session.user }
  }
)
