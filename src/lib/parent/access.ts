/* Pure helpers for the parent portal — no next/* or supabase imports so the
   module stays unit-testable under plain `node --test`. */

/* Where a parent lands after sign-in and where signed-out /dasbor visitors
   are sent back from. */
export const PARENT_LOGIN_PATH = '/pendaftaran/masuk'
export const PARENT_DASHBOARD_PATH = '/dasbor'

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
