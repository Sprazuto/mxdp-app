import { cache } from 'react'
import { redirect } from 'next/navigation'
import type { User } from '@supabase/supabase-js'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { isAdminEmail } from './access'

export type AdminSession =
  | { kind: 'admin'; user: User }
  | { kind: 'anonymous' }
  | { kind: 'forbidden'; user: User }

/* Deduped per request: layouts, pages and actions in the same render share
   one auth.getUser() round-trip. */
export const getAdminSession = cache(async (): Promise<AdminSession> => {
  if (!isSupabaseConfigured()) return { kind: 'anonymous' }
  const supabase = await createSupabaseAuthClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { kind: 'anonymous' }
  if (!isAdminEmail(user.email)) return { kind: 'forbidden', user }
  return { kind: 'admin', user }
})

/* Every admin page and server action calls this before touching applicant
   data — layout checks alone are not an authorization boundary. */
export async function requireAdmin(): Promise<User> {
  const session = await getAdminSession()
  if (session.kind === 'admin') return session.user
  redirect(
    session.kind === 'forbidden'
      ? '/admin/login?error=forbidden'
      : '/admin/login?error=auth'
  )
}
