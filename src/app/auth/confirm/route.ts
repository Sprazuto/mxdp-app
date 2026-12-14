import { NextResponse, type NextRequest } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import {
  checkRateLimitDistributed,
  getClientIp,
} from '@/lib/rate-limit'
import {
  ONBOARDING_GRANT_COOKIE,
  ONBOARDING_GRANT_TTL_SECONDS,
  PARENT_SET_PASSWORD_PATH,
  isOnboardingLinkType,
  isPlausibleTokenHash,
  signOnboardingGrant,
} from '@/lib/parent/onboarding'
import { PARENT_LOGIN_PATH, sanitizeParentNext } from '@/lib/parent/access'

/* Parent invite/recovery landing route. The admin-generated link carries a
   GoTrue token_hash — NOT a session — and arrives here as a top-level GET.
   verifyOtp redeems it exactly once (single-use, type-checked, expiry
   enforced by GoTrue) and the SSR client writes the session cookie onto the
   redirect response.

   Failure semantics are deliberately one generic redirect — a malformed,
   expired, replayed or wrong-type token all land on
   /pendaftaran/masuk?error=tautan. The route never renders token data, never
   logs it, and marks responses no-store so neither the URL (which carries
   the bearer material) nor the redirect is cached by intermediaries. */

const GENERIC_FAILURE = `${PARENT_LOGIN_PATH}?error=tautan`

function redirectResponse(request: NextRequest, path: string): NextResponse {
  const response = NextResponse.redirect(new URL(path, request.url), 307)
  response.headers.set('Cache-Control', 'no-store')
  response.headers.set('Referrer-Policy', 'no-referrer')
  return response
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams

  if (!isSupabaseConfigured()) {
    return redirectResponse(request, `${PARENT_LOGIN_PATH}?error=config`)
  }

  // Token-guessing brake: the token itself is high-entropy, but the endpoint
  // is public — keep verification attempts bounded per source IP. A denied
  // request never reaches GoTrue.
  const throttle = await checkRateLimitDistributed(
    `auth-confirm:${getClientIp(request)}`,
    20,
    10 * 60 * 1000
  )
  if (throttle.degraded) {
    console.warn('[auth/confirm] distributed limiter unavailable; decision is instance-local only')
  }
  if (!throttle.allowed) {
    return redirectResponse(request, GENERIC_FAILURE)
  }

  const type = params.get('type')
  const tokenHash = params.get('token_hash')
  if (!isOnboardingLinkType(type) || !isPlausibleTokenHash(tokenHash)) {
    return redirectResponse(request, GENERIC_FAILURE)
  }
  const next = sanitizeParentNext(params.get('next'))

  // Session cookies land on whichever response wins: the SSR client buffers
  // writes into `pendingCookies`, applied to the redirect we finally return.
  const pendingCookies: {
    name: string
    value: string
    options?: Parameters<NextResponse['cookies']['set']>[2]
  }[] = []
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          pendingCookies.push(...cookiesToSet)
        },
      },
    }
  )

  const { data, error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type,
  })

  let grant: string | null = null
  let destination = GENERIC_FAILURE
  if (!error && data.user && data.session) {
    // Verified: stamp the onboarding grant (signed, bound to this user's
    // id, short-lived). This — not "has a session" — is what authorizes the
    // set-password action, so a stolen/ordinary session alone can't set a
    // password for this account.
    const secret = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (secret) {
      grant = signOnboardingGrant(
        data.user.id,
        Math.floor(Date.now() / 1000),
        secret
      )
      destination = `${PARENT_SET_PASSWORD_PATH}?next=${encodeURIComponent(next)}`
    } else {
      console.error(
        '[auth/confirm] SUPABASE_SERVICE_ROLE_KEY missing; cannot stamp onboarding grant'
      )
    }
  }

  const response = redirectResponse(request, destination)
  // Honor whatever the SSR client decided cookie-wise — on success that is
  // the fresh session; on failure it may be a deliberate clear.
  pendingCookies.forEach(({ name, value, options }) =>
    response.cookies.set(name, value, options)
  )
  if (grant) {
    response.cookies.set(ONBOARDING_GRANT_COOKIE, grant, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: ONBOARDING_GRANT_TTL_SECONDS,
      path: '/',
    })
  }
  return response
}
