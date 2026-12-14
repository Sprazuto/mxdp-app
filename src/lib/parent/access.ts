/* Pure helpers for the parent portal — no next/* or supabase imports so the
   module stays unit-testable under plain `node --test`. */

/* Where a parent lands after sign-in and where signed-out /dasbor visitors
   are sent back from. */
export const PARENT_LOGIN_PATH = '/pendaftaran/masuk'
export const PARENT_DASHBOARD_PATH = '/dasbor'

/* Public set-password route: the admin-issued link lands here with its
   token; proxy.ts forwards that to /auth/confirm for the two-step
   redemption, then the post-verify redirect returns here to render the
   form. (Predecessor: /dasbor/sandi, kept as a redirect.) Lives in this
   pure module — proxy.ts is edge code and cannot reach node:crypto. */
export const PARENT_SET_PASSWORD_PATH = '/pendaftaran/atur-sandi'
export const AUTH_CONFIRM_PATH = '/auth/confirm'

/* ---------------------------------------------------------------------------
   Password policy for the invite/recovery set-password flow — enforced
   server-side in completeParentOnboarding and mirrored as input hints in
   SetPasswordForm. Returns an Indonesian error string for the first
   violated rule, null when the password is acceptable. Kept in this pure
   module because the client form imports the constants too.
   ------------------------------------------------------------------------ */
export const PASSWORD_MIN_LENGTH = 10
export const PASSWORD_MAX_LENGTH = 128

export function validateParentPassword(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Kata sandi minimal ${PASSWORD_MIN_LENGTH} karakter.`
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `Kata sandi maksimal ${PASSWORD_MAX_LENGTH} karakter.`
  }
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Kata sandi harus mengandung huruf dan angka.'
  }
  return null
}

/* Post-login redirect targets must stay inside the parent portal. An open
   redirect here would let a crafted /pendaftaran/masuk?next=... link bounce
   parents to an attacker origin, so the allowlist is a fixed set of
   internal path prefixes — never a URL the caller supplied wholesale. */
const ALLOWED_NEXT_PREFIXES = [PARENT_DASHBOARD_PATH] as const

export function sanitizeParentNext(raw: string | null | undefined): string {
  if (!raw) return PARENT_DASHBOARD_PATH
  const value = raw.trim()
  if (value.length === 0 || value.length > 200) return PARENT_DASHBOARD_PATH
  // Exactly one leading slash, then only plain path characters: no scheme,
  // no `//` network-path reference, no `..` segments, no %, ?, #, \ or
  // control characters.
  if (!/^\/[a-z0-9\-_~/]*$/i.test(value)) return PARENT_DASHBOARD_PATH
  if (!ALLOWED_NEXT_PREFIXES.some((p) => value === p || value.startsWith(`${p}/`))) {
    return PARENT_DASHBOARD_PATH
  }
  return value
}
