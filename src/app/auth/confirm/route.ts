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
  ONBOARDING_STAGING_COOKIE,
  ONBOARDING_STAGING_TTL_SECONDS,
  isOnboardingLinkType,
  isPlausibleTokenHash,
  signOnboardingGrant,
  signOnboardingStaging,
  verifyOnboardingStaging,
} from '@/lib/parent/onboarding'
import {
  AUTH_CONFIRM_PATH,
  PARENT_LOGIN_PATH,
  PARENT_SET_PASSWORD_PATH,
  sanitizeParentNext,
} from '@/lib/parent/access'
import { SITE, resolveSiteUrl } from '@/lib/site'

/* Parent invite/recovery redemption route — TWO-STEP on purpose.
   The admin-generated link (which lands on /pendaftaran/atur-sandi and is
   forwarded here) carries a GoTrue token_hash, which is
   single-use. Chat link previews (WhatsApp, iMessage), mail scanners and
   prefetchers all fetch URLs with GET, so GET must never redeem:
   - GET validates shape/type only, stages the parameters in a
     SameSite=Strict + HttpOnly + short-lived cookie, and renders a bare
     "continue" form. A scanner's discarded response burns nothing.
   - POST reads ONLY that cookie — a cross-site POST carries no
     SameSite=Strict cookie (and a mismatched Origin is refused) — then
     verifyOtp redeems the token exactly once, the SSR client writes the
     session cookie onto the redirect, and the signed user-bound grant is
     stamped. Only now does the token die.
   HEAD maps to GET in Next — it gets the same interstitial and still never
   reaches GoTrue.

   Failure semantics are deliberately one generic redirect — a malformed,
   expired, replayed or wrong-type token all land on
   /pendaftaran/masuk?error=tautan. The route never renders token data into
   markup or logs, and marks responses no-store so neither the URL (which
   carries the bearer material) nor the redirect is cached.
   NOTE: do NOT pin Referrer-Policy: no-referrer on this route — Chromium
   translates it into Origin: null on the continue-form POST, tripping the
   CSRF origin check; the only navigation the page can make is back to this
   same origin anyway. */

const GENERIC_FAILURE = `${PARENT_LOGIN_PATH}?error=tautan`

function redirectResponse(request: NextRequest, path: string): NextResponse {
  const response = NextResponse.redirect(new URL(path, request.url), 307)
  response.headers.set('Cache-Control', 'no-store')
  return response
}

function stagingCookieOptions() {
  return {
    httpOnly: true,
    // Strict — a cross-site form POST must arrive WITHOUT this cookie.
    sameSite: 'strict' as const,
    secure: process.env.NODE_ENV === 'production',
    maxAge: ONBOARDING_STAGING_TTL_SECONDS,
    path: AUTH_CONFIRM_PATH,
  }
}

function clearStaging(response: NextResponse): NextResponse {
  response.cookies.set(ONBOARDING_STAGING_COOKIE, '', {
    ...stagingCookieOptions(),
    maxAge: 0,
  })
  return response
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[
        c
      ] as string)
  )
}

/* Deliberately minimal, self-contained page — no assets, no scripts, no
   outbound requests a scanner could follow. */
function renderInterstitial(siteName: string): string {
  const name = escapeHtml(siteName)
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Atur Kata Sandi — ${name}</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#fdf6ef;font-family:ui-sans-serif,system-ui,sans-serif;color:#3f3a34}
.card{max-width:26rem;margin:1rem;padding:2rem;background:#fff;border:1px solid #f0e2d4;border-radius:1rem;box-shadow:0 1px 4px rgba(0,0,0,.06)}
h1{font-size:1.25rem;margin:0 0 .75rem}
p{margin:.5rem 0;line-height:1.55;font-size:.95rem}
.muted{color:#7d7468;font-size:.85rem}
button{margin-top:1.25rem;width:100%;padding:.75rem 1rem;border:0;border-radius:.75rem;background:#e8853d;color:#fff;font-size:1rem;font-weight:600;cursor:pointer}
button:hover{background:#d4752f}
</style>
</head>
<body>
<main class="card">
<h1>Atur Kata Sandi</h1>
<p>Anda membuka tautan resmi ${name} untuk mengatur kata sandi akun Dasbor Orang Tua.</p>
<p class="muted">Tautan ini hanya dapat dipakai satu kali. Klik tombol di bawah untuk melanjutkan.</p>
<form method="post" action="${AUTH_CONFIRM_PATH}">
<button type="submit">Lanjutkan</button>
</form>
</main>
</body>
</html>`
}

async function throttle(request: NextRequest): Promise<boolean> {
  // Token-guessing brake: the token itself is high-entropy, but the
  // endpoint is public — keep attempts bounded per source IP. A denied
  // request never reaches GoTrue.
  const result = await checkRateLimitDistributed(
    `auth-confirm:${getClientIp(request)}`,
    20,
    10 * 60 * 1000
  )
  if (result.degraded) {
    console.warn('[auth/confirm] distributed limiter unavailable; decision is instance-local only')
  }
  return result.allowed
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams

  // The signing secret stamps the staged cookie and (later) the grant —
  // fail fast rather than stage a redemption that cannot complete.
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!isSupabaseConfigured() || !secret) {
    return redirectResponse(request, `${PARENT_LOGIN_PATH}?error=config`)
  }

  if (!(await throttle(request))) {
    return redirectResponse(request, GENERIC_FAILURE)
  }

  const type = params.get('type')
  const tokenHash = params.get('token_hash')
  if (!isOnboardingLinkType(type) || !isPlausibleTokenHash(tokenHash)) {
    return redirectResponse(request, GENERIC_FAILURE)
  }
  const next = sanitizeParentNext(params.get('next'))

  // NEVER redeem on GET: stage the parameters and render the confirmation
  // step. The token stays out of the markup — it lives only in the
  // SameSite=Strict HttpOnly cookie until the parent clicks through.
  const response = new NextResponse(renderInterstitial(SITE.fullName), {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
    },
  })
  response.cookies.set(
    ONBOARDING_STAGING_COOKIE,
    signOnboardingStaging(
      type,
      tokenHash,
      next,
      Math.floor(Date.now() / 1000),
      secret
    ),
    stagingCookieOptions()
  )
  return response
}

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return redirectResponse(request, `${PARENT_LOGIN_PATH}?error=config`)
  }

  // CSRF belt on top of the SameSite=Strict cookie: a REAL mismatched
  // Origin is refused; 'null' (opaque context — e.g. a Referrer-Policy:
  // no-referrer page, sandboxed frame, privacy mode) is treated like an
  // absent Origin and relies on the cookie's Strict scoping — a cross-site
  // POST can forge 'null' but can never carry the staged cookie.
  const origin = request.headers.get('origin')
  if (
    origin &&
    origin !== 'null' &&
    origin !== new URL(request.url).origin &&
    /* The configured canonical origin counts as same-site too: the Pages
       front door proxies this deployment on a different public host, so a
       genuine in-app POST can carry that Origin. SameSite=Strict remains
       the real gate — a foreign client still cannot mint the staged cookie. */
    origin !== new URL(resolveSiteUrl()).origin
  ) {
    return redirectResponse(request, GENERIC_FAILURE)
  }

  if (!(await throttle(request))) {
    return redirectResponse(request, GENERIC_FAILURE)
  }

  // Check the signing secret BEFORE anything else — it verifies the staged
  // cookie and later stamps the grant; without it the staged material is
  // unreadable and consuming the token could never complete.
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!secret) {
    console.error(
      '[auth/confirm] SUPABASE_SERVICE_ROLE_KEY missing; cannot verify staging or stamp onboarding grant'
    )
    return clearStaging(
      redirectResponse(request, `${PARENT_LOGIN_PATH}?error=config`)
    )
  }

  const staged = verifyOnboardingStaging(
    request.cookies.get(ONBOARDING_STAGING_COOKIE)?.value,
    secret,
    Math.floor(Date.now() / 1000)
  )
  if (!staged) {
    return redirectResponse(request, GENERIC_FAILURE)
  }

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
    token_hash: staged.tokenHash,
    type: staged.type,
  })

  let grant: string | null = null
  let destination = GENERIC_FAILURE
  if (!error && data.user && data.session) {
    // Verified: stamp the onboarding grant (signed, bound to this user's
    // id, short-lived). This — not "has a session" — is what authorizes the
    // set-password action, so a stolen/ordinary session alone can't set a
    // password for this account.
    grant = signOnboardingGrant(
      data.user.id,
      Math.floor(Date.now() / 1000),
      secret
    )
    destination = `${PARENT_SET_PASSWORD_PATH}?next=${encodeURIComponent(staged.next)}`
  }

  // The staged material is spent either way — success consumed the token,
  // failure must not leave a replayable cookie behind.
  const response = clearStaging(redirectResponse(request, destination))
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
