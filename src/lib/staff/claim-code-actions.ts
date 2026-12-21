'use server'

import { revalidatePath } from 'next/cache'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { getSite } from '@/lib/site-server'
import {
  ClaimCodeError,
  mintClaimCode,
  toClaimCodeGrantView,
} from '@/lib/claim-codes'
import { isUuid } from '@/lib/admin/access'
import { StaffDataError } from './data'
import { STAFF_LEADER_ROLES } from './access'
import { requireStaffRole } from './auth'
import type { ClaimCodeActionState } from '@/lib/admin/claim-code-actions'

const fail = (error: string): ClaimCodeActionState => ({
  ok: false,
  error,
  grant: null,
})

/* Staff portal: same mint action as the admin panel, authorized per the
   staff session. A real staff leader runs the RPC as `authenticated` —
   migration 19's gate passes only for ADMIN/KEPALA_SEKOLAH; the
   admin-fallback session (no staff row) uses the service role, the same
   trust level the /admin area grants it. Guru never reaches this action:
   the page gate refuses them before the RPC gate ever runs. */
export async function staffClaimCodeAction(
  _prev: ClaimCodeActionState,
  formData: FormData
): Promise<ClaimCodeActionState> {
  const identity = await requireStaffRole(STAFF_LEADER_ROLES)
  const registrationId = String(formData.get('registrationId') ?? '').trim()
  if (!isUuid(registrationId)) {
    return fail('Data siswa tidak valid.')
  }

  const client = identity.staff
    ? await createSupabaseAuthClient()
    : createServiceRoleClient()

  /* The handoff targets the registration's own parent phone — read it
     under the caller's identity (leaders may read parent_phone, service
     role always may). A student the caller cannot read is refused here,
     before any code exists. */
  const { data: registration, error: regError } = await client
    .from('registrations')
    .select('registration_number, parent_phone')
    .eq('id', registrationId)
    .maybeSingle()
  if (regError) {
    console.error('[staf-claim] registration lookup failed:', regError.message)
    return fail('Gagal memuat data siswa.')
  }
  if (!registration) {
    return fail('Siswa tidak ditemukan atau di luar kewenangan Anda.')
  }

  let minted
  try {
    minted = await mintClaimCode(client, registrationId, identity.user.id)
  } catch (e) {
    if (e instanceof StaffDataError || e instanceof ClaimCodeError) {
      return fail(e.message)
    }
    return fail('Gagal membuat kode klaim.')
  }

  const site = await getSite()
  revalidatePath(`/staf/siswa/${registrationId}`)
  revalidatePath(`/admin/registrations/${registrationId}`)
  return {
    ok: true,
    error: null,
    grant: toClaimCodeGrantView(
      site.fullName,
      registration.parent_phone,
      minted
    ),
  }
}
