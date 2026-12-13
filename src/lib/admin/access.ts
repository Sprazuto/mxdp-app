/* Pure helpers for the MXDP Admin area — no next/* or supabase imports so the
   module stays unit-testable under plain `node --test`. */

export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false
  return adminEmails().includes(email.trim().toLowerCase())
}

/* wa.me requires an international number with no punctuation. Submissions are
   Indonesian: a leading 0 is the domestic trunk prefix, so map it to 62. */
export function waHref(phone: string): string {
  let digits = phone.replace(/\D/g, '')
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`
  return `https://wa.me/${digits}`
}

/* User input feeds PostgREST `.or('col.ilike.%term%')` filters; strip the
   characters that would break the filter string or act as wildcards. */
export function sanitizeSearch(term: string): string {
  return term.replace(/[%,()_"'\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
}

export function clampPage(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw
  const page = Number.parseInt(value ?? '', 10)
  return Number.isFinite(page) && page > 0 ? page : 1
}

export function firstParam(raw: string | string[] | undefined): string {
  return (Array.isArray(raw) ? raw[0] : raw) ?? ''
}
