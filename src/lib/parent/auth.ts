import { cache } from 'react'
import { redirect } from 'next/navigation'
import type { User } from '@supabase/supabase-js'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { PARENT_DASHBOARD_PATH, PARENT_LOGIN_PATH } from './access'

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
