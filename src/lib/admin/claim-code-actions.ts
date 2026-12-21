'use server'

import { revalidatePath } from 'next/cache'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { getSite } from '@/lib/site-server'
import {
  ClaimCodeError,
  mintClaimCode,
  toClaimCodeGrantView,
} from '@/lib/claim-codes'
import { isUuid } from './access'
import { requireAdmin } from './auth'
import { getRegistration } from './data'
import type { ClaimCodeGrantView } from '@/types/claim'

export interface ClaimCodeActionState {
  ok: boolean
  error: string | null
  /* Freshly minted code + ready-to-send WhatsApp handoff, shown once in
     the panel. The code stays redisplayable via the gated read RPC while
     it is active — it is a bearer token for ONE registration link. */
  grant: ClaimCodeGrantView | null
}

/* Admin panel: mint (or re-mint) the claim code for one registration.
   Only allowlisted admins reach this — the RPC additionally refuses any
   caller that is not service_role or an active staff leader. Re-minting
   revokes the previous active code, so a leaked code dies on the spot. */
export async function claimCodeAction(
  _prev: ClaimCodeActionState,
  formData: FormData
): Promise<ClaimCodeActionState> {
  const fail = (error: string): ClaimCodeActionState => ({
    ok: false,
    error,
    grant: null,
  })

  const admin = await requireAdmin()
  const registrationId = String(formData.get('registrationId') ?? '').trim()
  if (!isUuid(registrationId)) {
    return fail('Registrasi tidak valid.')
  }

  const client = createServiceRoleClient()
  let registration
  try {
    registration = await getRegistration(client, registrationId)
  } catch {
    return fail('Gagal memuat registrasi.')
  }
  if (!registration) {
    return fail('Registrasi tidak ditemukan.')
  }

  let minted
  try {
    minted = await mintClaimCode(client, registrationId, admin.id)
  } catch (e) {
    return fail(
      e instanceof ClaimCodeError ? e.message : 'Gagal membuat kode klaim.'
    )
  }

  const site = await getSite()
  revalidatePath(`/admin/registrations/${registrationId}`)
  revalidatePath(`/staf/siswa/${registrationId}`)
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
