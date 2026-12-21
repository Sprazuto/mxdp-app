import { cache } from 'react'
import { redirect } from 'next/navigation'
import type { User } from '@supabase/supabase-js'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { isAdminEmail } from '@/lib/admin/access'
import { STAFF_HOME_PATH, STAFF_LOGIN_PATH } from './access'
import type { StaffMember, StaffRole } from '@/types/staff'

export type StaffSession =
  /* Signed in AND backed by an active staff row — role comes from the
     directory, which is the source of truth for RLS too. */
  | { kind: 'staff'; user: User; staff: StaffMember }
  /* Signed in, no staff row, but on the ADMIN_EMAILS allowlist — treated
     as role ADMIN so the existing /admin operators can open /staf before
     their staff row exists. Data reads go through the service role, the
     same trust level the admin area already grants. */
  | { kind: 'admin-fallback'; user: User }
  | { kind: 'anonymous' }
  /* Signed in but neither a staff member nor an allowlisted admin — a
     parent account lands here. */
  | { kind: 'forbidden'; user: User }
  /* The staff schema is missing/unreadable (migration 13 not applied) —
     surfaces as an honest "belum tersedia" state, not a crash. */
  | { kind: 'unavailable' }

/* Deduped per request like getAdminSession/getParentSession. The staff-row
   lookup runs through the caller's own auth client — the migration-13
   SELECT policy returns the row for staff and an empty result for everyone
   else, so a parent account can never probe the directory. */
export const getStaffSession = cache(async (): Promise<StaffSession> => {
  if (!isSupabaseConfigured()) return { kind: 'anonymous' }
  const supabase = await createSupabaseAuthClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { kind: 'anonymous' }

  const { data, error } = await supabase
    .from('staff')
    .select('id, user_id, full_name, role, phone, position, is_active')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .maybeSingle()
  if (error) {
    console.error('[staf] staff lookup failed:', error.message)
    return { kind: 'unavailable' }
  }
  if (data) return { kind: 'staff', user, staff: data as StaffMember }
  if (isAdminEmail(user.email)) return { kind: 'admin-fallback', user }
  return { kind: 'forbidden', user }
})

export interface StaffIdentity {
  user: User
  role: StaffRole
  /* NULL for the admin-fallback session (env allowlist, no staff row). */
  staff: StaffMember | null
}

/* The real authorization boundary for /staf — every page and server action
   calls this before touching school data; proxy.ts is only the optimistic
   gate. Fails closed to the staff login page. */
export async function requireStaff(): Promise<StaffIdentity> {
  const session = await getStaffSession()
  if (session.kind === 'staff') {
    return { user: session.user, staff: session.staff, role: session.staff.role }
  }
  if (session.kind === 'admin-fallback') {
    return { user: session.user, staff: null, role: 'ADMIN' }
  }
  redirect(
    session.kind === 'forbidden'
      ? `${STAFF_LOGIN_PATH}?error=forbidden`
      : session.kind === 'unavailable'
        ? `${STAFF_LOGIN_PATH}?error=config`
        : `${STAFF_LOGIN_PATH}?error=auth`
  )
}

/* Section gate for leader-only surfaces (Siswa, Rekap). A guru deep-linking
   into them lands back on her own dashboard instead of seeing a 403 page —
   the RLS boundary stays the real enforcement regardless. */
export async function requireStaffRole(roles: readonly StaffRole[]): Promise<StaffIdentity> {
  const identity = await requireStaff()
  if (!roles.includes(identity.role)) redirect(STAFF_HOME_PATH)
  return identity
}
