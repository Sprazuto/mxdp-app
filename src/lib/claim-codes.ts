/* Thin wrappers over migration-19 claim-code RPCs. The table itself has
   zero grants for public roles — these functions are the ONLY read/write
   surface, and each RPC re-checks authorization server-side. */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { ActiveClaimCode, ClaimCodeGrantView } from '@/types/claim'
import { buildClaimCodeMessage, CLAIM_CODE_TTL_SECONDS } from './claim'
import { waMessageHref } from './admin/notify'
import { resolveSiteUrl } from './site'

export class ClaimCodeError extends Error {}

type RpcClient = Pick<SupabaseClient, 'rpc'>

interface MintRpcResult {
  ok?: boolean
  code?: string
  expires_at?: string
  registration_id?: string
  registration_number?: string
  child_full_name?: string
}

/* Mints a fresh single-use code for the registration; every still-active
   predecessor is revoked inside the RPC. Callable by service role (admin
   panel / admin-fallback) or an authenticated staff leader — the RPC gate
   is the authority. createdBy is the auth user to record as issuer. */
export async function mintClaimCode(
  client: RpcClient,
  registrationId: string,
  createdBy: string
): Promise<ActiveClaimCode> {
  const { data, error } = await client.rpc('create_registration_claim_code', {
    p_registration_id: registrationId,
    p_ttl_seconds: CLAIM_CODE_TTL_SECONDS,
    p_created_by: createdBy,
  })
  if (error) throw new ClaimCodeError(error.message)
  const result = (data ?? {}) as MintRpcResult
  if (!result.ok || !result.code || !result.expires_at) {
    throw new ClaimCodeError('Respons pembuatan kode tidak lengkap.')
  }
  return { code: result.code, expiresAt: result.expires_at }
}

/* The currently redeemable code for the registration, or null when none is
   active. Same RPC gate as minting — a parent account gets an RPC error,
   never the code. */
export async function getActiveClaimCode(
  client: RpcClient,
  registrationId: string
): Promise<ActiveClaimCode | null> {
  const { data, error } = await client.rpc('get_registration_claim_code', {
    p_registration_id: registrationId,
  })
  if (error) throw new ClaimCodeError(error.message)
  const result = (data ?? {}) as { ok?: boolean; code?: string | null; expires_at?: string }
  if (!result.ok || !result.code || !result.expires_at) return null
  return { code: result.code, expiresAt: result.expires_at }
}

/* Wraps an active code with its WhatsApp handoff for the admin/staff
   panel: the same wa.me prefilled pattern as the onboarding link (built
   server-side so the message carries the site name and portal URL).
   waHref is null when the registration carries no parent phone. */
export function toClaimCodeGrantView(
  siteName: string,
  parentPhone: string | null | undefined,
  code: ActiveClaimCode
): ClaimCodeGrantView {
  const message = buildClaimCodeMessage(
    siteName,
    code.code,
    code.expiresAt,
    resolveSiteUrl()
  )
  return {
    ...code,
    message,
    waHref: parentPhone?.trim() ? waMessageHref(parentPhone, message) : null,
  }
}
