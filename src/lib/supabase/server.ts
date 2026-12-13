import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'
import { isSupabaseConfigured } from './client'

/* Cookie-aware SSR client for the signed-in user's own session. Unlike
   createSupabaseServerClient (anon, cookie-less, for public form inserts),
   this one carries the auth cookie so auth.getUser()/signInWithPassword work.
   Cookie writes only succeed in Server Actions and Route Handlers; the
   try/catch keeps renders (where cookies() is read-only) safe. */
export async function createSupabaseAuthClient(): Promise<SupabaseClient> {
  if (!isSupabaseConfigured()) {
    throw new Error(
      'Supabase is not configured: NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are required'
    )
  }
  const cookieStore = await cookies()
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // Called from a Server Component render — proxy.ts refreshes the
            // session cookie, so the skipped write is safe to ignore.
          }
        },
      },
    }
  )
}
