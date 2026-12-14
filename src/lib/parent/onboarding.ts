import { createHmac, timingSafeEqual } from 'node:crypto'
import { PARENT_SET_PASSWORD_PATH, sanitizeParentNext } from './access.ts'

/* Parent onboarding: admin-issued invite/recovery links →
   /pendaftaran/atur-sandi → /auth/confirm → set-password form back at
   /pendaftaran/atur-sandi. This module holds the pure policy and the
   HMAC "onboarding grant" helpers so everything is unit-testable under
   `node --test`. The grant is what separates this flow from a plain
   authenticated session: updateUser() would accept ANY valid session, so
   password changes gated on "signed in" alone would be insecure. Instead,
   /auth/confirm only stamps this signed, user-bound, short-lived cookie
   AFTER a real invite/recovery token verifies — and the set-password page
   and action both require it. */

/* HttpOnly cookie written by /auth/confirm after a token verifies. Value is
   signed and bound to the verified user's id — possession of any OTHER
   session (a normal password login, another parent's session) never yields
   a valid grant for this user.
   Honest scope: the grant is bearer-until-expiry, NOT single-use — a
   preserved value replays within its TTL alongside the bound session
   (single-use would need a server-side consumed-jti store, i.e. a table
   migration — deliberately not done here). */
export const ONBOARDING_GRANT_COOKIE = 'mx-po'

/* How long after token verification the parent has to set a password.
   One hour is generous for a link clicked intentionally, small enough that
   an abandoned browser session cannot be weaponized later. */
export const ONBOARDING_GRANT_TTL_SECONDS = 60 * 60

/* Only the verification types this app itself issues are accepted. GoTrue
   supports more (signup/magiclink/email_change) — none are used here, and
   accepting them would let a token minted for another purpose open the
   set-password flow. */
export const ONBOARDING_LINK_TYPES = ['invite', 'recovery'] as const
export type OnboardingLinkType = (typeof ONBOARDING_LINK_TYPES)[number]

export function isOnboardingLinkType(raw: string | null | undefined): raw is OnboardingLinkType {
  return raw === 'invite' || raw === 'recovery'
}

/* Coarse input gate before the token reaches GoTrue — never the
   authorization check (verifyOtp does that), just rejects obvious garbage:
   whitespace, URL-breaking characters, absurd lengths. GoTrue token hashes
   are base64url-ish (`[A-Za-z0-9._~-]` covers the observed alphabets). */
export function isPlausibleTokenHash(
  raw: string | null | undefined
): raw is string {
  if (!raw) return false
  return /^[A-Za-z0-9._~-]{8,512}$/.test(raw)
}

/* ---------------------------------------------------------------------------
   Staged-redemption cookie. Chat link previews (WhatsApp, iMessage), mail
   scanners and prefetchers fetch URLs with GET — and GoTrue tokens are
   single-use — so GET must NEVER redeem. GET instead stages the verified
   shape-checked parameters in a SameSite=Strict, HttpOnly, short-lived
   cookie and renders a bare confirmation form; only the explicit POST
   redeems. SameSite=Strict means a cross-site POST carries no cookie → no
   token → denial, which is the CSRF control (Origin is checked too).
   The payload is HMAC-signed (same key discipline as the grant) with a
   server-checked issued-at: a cookie-tossed or tampered value is refused
   before GoTrue, and expiry no longer relies on client Max-Age alone.
   Honest residual: this does NOT stop login-CSRF via a legitimate token the
   ATTACKER owns — a staged cookie minted for the attacker's own valid link
   verifies fine; it only closes forgery/injection of unsigned material. */
export const ONBOARDING_STAGING_COOKIE = 'mx-ct'
export const ONBOARDING_STAGING_TTL_SECONDS = 10 * 60

/* Wire format `v1|<iat>|<type>|<tokenHash>|<uriEncodedNext>|<hmac-hex>` —
   every character is cookie-octet-legal. Set-Cookie percent-encodes the
   whole value and request parsers may decode it once — so split on `|`
   directly first, and only then try ONE outer decode; decoding blindly
   twice would corrupt the inner-encoded `next` that was signed. */
function splitOnboardingStaging(raw: string): string[] | null {
  const direct = raw.split('|')
  if (direct.length === 6) return direct
  try {
    const decoded = decodeURIComponent(raw).split('|')
    return decoded.length === 6 ? decoded : null
  } catch {
    return null
  }
}
export function signOnboardingStaging(
  type: OnboardingLinkType,
  tokenHash: string,
  next: string,
  issuedAtSeconds: number,
  secret: string
): string {
  const payload = [
    'v1',
    String(issuedAtSeconds),
    type,
    tokenHash,
    encodeURIComponent(next),
  ].join('|')
  const sig = createHmac('sha256', secret).update(payload).digest('hex')
  return `${payload}|${sig}`
}

export function verifyOnboardingStaging(
  raw: string | null | undefined,
  secret: string,
  nowSeconds: number,
  ttlSeconds: number = ONBOARDING_STAGING_TTL_SECONDS
): { type: OnboardingLinkType; tokenHash: string; next: string } | null {
  if (!raw || !secret) return null
  const parts = splitOnboardingStaging(raw)
  if (!parts || parts[0] !== 'v1') return null
  const [, issuedAtRaw, type, tokenHash, nextRaw, sig] = parts
  const issuedAt = Number.parseInt(issuedAtRaw, 10)
  if (!Number.isFinite(issuedAt)) return null
  if (issuedAt > nowSeconds + 60) return null // not-from-the-future skew guard
  if (nowSeconds - issuedAt > ttlSeconds) return null
  if (!isOnboardingLinkType(type) || !isPlausibleTokenHash(tokenHash)) {
    return null
  }
  const expected = createHmac('sha256', secret)
    .update(parts.slice(0, 5).join('|'))
    .digest('hex')
  if (expected.length !== sig.length) return null
  if (!timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return null
  try {
    return {
      type,
      tokenHash,
      next: sanitizeParentNext(decodeURIComponent(nextRaw)),
    }
  } catch {
    return null
  }
}

/* ---------------------------------------------------------------------------
   Onboarding grant — v1.<userId>.<issuedAtUnix>.<hmac-hex>
   Keyed on SUPABASE_SERVICE_ROLE_KEY, which is already the app's strongest
   server-only secret; a separate signing secret would add config surface
   without adding separation (both guard "did OUR confirm route verify a
   real token for THIS user"). */
export function signOnboardingGrant(
  userId: string,
  issuedAtSeconds: number,
  secret: string
): string {
  const payload = `v1.${userId}.${issuedAtSeconds}`
  const sig = createHmac('sha256', secret).update(payload).digest('hex')
  return `${payload}.${sig}`
}

export function verifyOnboardingGrant(
  raw: string | null | undefined,
  userId: string,
  secret: string,
  nowSeconds: number,
  ttlSeconds: number = ONBOARDING_GRANT_TTL_SECONDS
): boolean {
  if (!raw || !secret) return false
  const parts = raw.split('.')
  if (parts.length !== 4 || parts[0] !== 'v1') return false
  const [, grantUserId, issuedAtRaw, sig] = parts
  const issuedAt = Number.parseInt(issuedAtRaw, 10)
  if (!Number.isFinite(issuedAt)) return false
  if (issuedAt > nowSeconds + 60) return false // not-from-the-future skew guard
  if (nowSeconds - issuedAt > ttlSeconds) return false
  if (grantUserId !== userId) return false
  const expected = createHmac('sha256', secret)
    .update(`v1.${grantUserId}.${issuedAt}`)
    .digest('hex')
  if (expected.length !== sig.length) return false
  return timingSafeEqual(Buffer.from(expected), Buffer.from(sig))
}

/* The link the admin delivers out-of-band. It targets OUR
   /pendaftaran/atur-sandi — not Supabase's /auth/v1/verify — so the token
   only ever travels to this origin; the page forwards it to /auth/confirm
   for the preview-safe two-step redemption. */
export function buildOnboardingConfirmUrl(
  origin: string,
  params: { tokenHash: string; type: OnboardingLinkType }
): string {
  const url = new URL(PARENT_SET_PASSWORD_PATH, origin)
  url.searchParams.set('token_hash', params.tokenHash)
  url.searchParams.set('type', params.type)
  return url.toString()
}

/* Copyable message body for the admin's OWN verified channel (WhatsApp
   chat, SMS). Riding inside a wa.me prefilled URL is safe BECAUSE the
   landing route never redeems on GET: a link-preview fetch only sees the
   interstitial — the single-use token survives until a human clicks
   through. Still, the link grants account access, so the message warns
   the recipient not to forward it. */
export function buildOnboardingDeliveryMessage(
  siteName: string,
  url: string,
  kind: OnboardingLinkType
): string {
  const intent =
    kind === 'invite'
      ? 'mengaktifkan akun Dasbor Orang Tua dan membuat kata sandi'
      : 'mengatur ulang kata sandi akun Dasbor Orang Tua'
  return (
    `Assalamu'alaikum, ini tautan resmi ${siteName} untuk ${intent}. ` +
    `Tautan hanya bisa dipakai satu kali dan kedaluwarsa — mohon jangan diteruskan ke siapa pun.\n\n${url}`
  )
}
