import { createBrowserClient, createServerClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'

const supabaseUrl = (): string => process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const supabaseAnonKey = (): string => process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''

export const isSupabaseConfigured = (): boolean => {
  return Boolean(supabaseUrl() && supabaseAnonKey())
}

const assertSupabaseConfigured = (): void => {
  if (!isSupabaseConfigured()) {
    throw new Error(
      'Supabase is not configured: NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are required'
    )
  }
}

export const createSupabaseBrowserClient = (): SupabaseClient => {
  assertSupabaseConfigured()
  return createBrowserClient(supabaseUrl(), supabaseAnonKey())
}

export const createSupabaseServerClient = (): SupabaseClient => {
  assertSupabaseConfigured()
  return createServerClient(supabaseUrl(), supabaseAnonKey(), {
    cookies: {
      getAll() {
        return []
      },
      setAll() {},
    },
  })
}

export const getSupabaseBrowserClient = (): SupabaseClient => {
  if (typeof window === 'undefined') {
    return createSupabaseServerClient()
  }
  return createSupabaseBrowserClient()
}
