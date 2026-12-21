/* Cloudflare Turnstile server-side verification for the public form
   endpoints (/api/contact, /api/ppdb). Canonical flow: browser widget →
   our API route → siteverify. The browser never calls siteverify itself.

   Fail policy: in demo mode the routes short-circuit before this code
   runs, so nothing here applies (and nothing is stored anyway). Outside
   demo mode EVERY failure path is fail-closed — missing secret, empty
   hostname allowlist, absent/oversized token, upstream error, or a
   rejected token all deny the request.

   Env (see .env.local.example):
     NEXT_PUBLIC_TURNSTILE_SITE_KEY — widget sitekey, renders the widget
     TURNSTILE_SECRET_KEY           — server-only siteverify secret
     TURNSTILE_HOSTNAMES            — comma-separated allowlist compared
       against the hostname siteverify reports. Production values must not
       include localhost/127.0.0.1: those let a token solved off-site pass. */

const SITEVERIFY_URL =
  'https://challenges.cloudflare.com/turnstile/v0/siteverify'
const TOKEN_MAX_LENGTH = 2048
const SITEVERIFY_TIMEOUT_MS = 10_000

export type TurnstileFailure =
  /* Secret or hostname allowlist not configured — a deploy problem, not
     a user problem. */
  | 'unconfigured'
  /* Token absent, empty, wrong type, or oversized. */
  | 'missing_token'
  /* Siteverify answered but rejected the token (invalid, expired,
     already redeemed, wrong action, or unexpected hostname). */
  | 'rejected'
  /* Network, non-2xx, or non-JSON response from siteverify. */
  | 'upstream'

export type TurnstileResult =
  | { ok: true }
  | { ok: false; reason: TurnstileFailure }

export function expectedTurnstileHostnames(
  env: { readonly [key: string]: string | undefined } = process.env
): Set<string> {
  return new Set(
    (env.TURNSTILE_HOSTNAMES ?? '')
      .split(',')
      .map((hostname) => hostname.trim().toLowerCase())
      .filter(Boolean)
  )
}

export type VerifyTurnstileOptions = {
  /* Stable per-surface action; siteverify must echo it back. */
  action: string
  /* Trusted client IP (getClientIp); forwarded as remoteip. */
  remoteip?: string
  /* Test seams — production callers leave these unset and env supplies
     the values. */
  secret?: string
  hostnames?: ReadonlySet<string>
  fetchImpl?: typeof fetch
}

export async function verifyTurnstileToken(
  token: unknown,
  opts: VerifyTurnstileOptions
): Promise<TurnstileResult> {
  const secret = opts.secret ?? process.env.TURNSTILE_SECRET_KEY
  const hostnames = opts.hostnames ?? expectedTurnstileHostnames()
  if (!secret || hostnames.size === 0) {
    return { ok: false, reason: 'unconfigured' }
  }
  if (
    typeof token !== 'string' ||
    token.length === 0 ||
    token.length > TOKEN_MAX_LENGTH
  ) {
    return { ok: false, reason: 'missing_token' }
  }

  let result: {
    success?: boolean
    action?: string
    hostname?: string
    'error-codes'?: string[]
  }
  try {
    const params = new URLSearchParams({ secret, response: token })
    if (opts.remoteip && opts.remoteip !== 'unknown') {
      params.set('remoteip', opts.remoteip)
    }
    const res = await (opts.fetchImpl ?? fetch)(SITEVERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params,
      signal: AbortSignal.timeout(SITEVERIFY_TIMEOUT_MS),
    })
    if (!res.ok) return { ok: false, reason: 'upstream' }
    result = (await res.json()) as typeof result
  } catch {
    return { ok: false, reason: 'upstream' }
  }

  if (
    result.success !== true ||
    result.action !== opts.action ||
    typeof result.hostname !== 'string' ||
    !hostnames.has(result.hostname.toLowerCase())
  ) {
    return { ok: false, reason: 'rejected' }
  }
  return { ok: true }
}
