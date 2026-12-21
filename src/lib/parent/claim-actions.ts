'use server'

import { revalidatePath } from 'next/cache'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { getParentSession } from './auth'
import type { ParentClaimState } from '@/types/claim'

interface ClaimRpcResult {
  ok?: boolean
  error?: string
  retry_after_seconds?: number
  registration_id?: string
  registration_number?: string
  child_full_name?: string
  already_linked?: boolean
}

/* Human copy per RPC failure — the RPC distinguishes states, the parent
   sees one honest sentence. Nothing here reveals whether a code exists for
   a particular registration beyond what the code's own holder already
   knows. */
const CLAIM_ERRORS: Record<string, string> = {
  invalid_code: 'Kode tidak dikenal. Periksa kembali kode dari sekolah.',
  expired_code: 'Kode sudah kedaluwarsa. Minta kode baru ke sekolah.',
  already_used: 'Kode sudah pernah dipakai. Minta kode baru bila perlu.',
  unauthenticated: 'Sesi Anda berakhir. Masuk kembali lalu coba lagi.',
}

/* "Tautkan anak dengan kode": the parent's ONLY self-service linking path.
   Runs the RPC as the parent's own `authenticated` session — auth.uid()
   inside the function is the link's parent_user_id, and failure attempts
   are rate-limited database-side (5 per 10 minutes), so a stolen session
   cannot brute-force codes either. */
export async function claimChildAction(
  _prev: ParentClaimState,
  formData: FormData
): Promise<ParentClaimState> {
  const fail = (error: string): ParentClaimState => ({
    ok: false,
    error,
    childName: null,
  })

  const code = String(formData.get('code') ?? '').trim()
  if (!code) return fail('Masukkan kode klaim dari sekolah.')
  if (!isSupabaseConfigured()) return fail('Layanan belum dikonfigurasi.')

  const session = await getParentSession()
  if (session.kind !== 'user') {
    return fail('Sesi Anda berakhir. Masuk kembali lalu coba lagi.')
  }

  const supabase = await createSupabaseAuthClient()
  const { data, error } = await supabase.rpc('claim_registration_by_code', {
    p_code: code,
  })
  if (error) {
    console.error('[parent-claim] rpc failed:', error.message)
    return fail('Gagal memproses kode. Coba lagi nanti.')
  }
  const result = (data ?? {}) as ClaimRpcResult
  if (!result.ok) {
    if (result.error === 'rate_limited') {
      const mins = Math.max(1, Math.ceil((result.retry_after_seconds ?? 600) / 60))
      return fail(`Terlalu banyak percobaan. Coba lagi dalam ${mins} menit.`)
    }
    return fail(CLAIM_ERRORS[result.error ?? ''] ?? 'Kode tidak dapat dipakai.')
  }

  revalidatePath('/dasbor')
  return {
    ok: true,
    error: null,
    childName: result.child_full_name ?? result.registration_number ?? null,
  }
}
