/* Row shapes mirror supabase/migrations/07_parent_portal_ownership.sql
   column-for-column; keep in sync with the migration. */

import type { RegistrationStatus } from './admin.ts'

export interface RegistrationParent {
  registration_id: string
  parent_user_id: string
  linked_at: string
  linked_by: string | null
}

/* Exactly the columns migration 07 grants to the `authenticated` role on
   public.registrations — selecting anything else errors at PostgREST. This
   is also the full parent-facing dashboard surface: a parent sees only
   registrations an admin explicitly linked to their auth user. */
export interface LinkedRegistration {
  id: string
  created_at: string
  registration_number: string
  child_full_name: string
  child_nickname: string | null
  program_applied: string
  status: RegistrationStatus
}

/* Admin-side view of a link row with the auth user's email resolved. */
export interface LinkedParentView {
  parentUserId: string
  email: string | null
  linkedAt: string
}
