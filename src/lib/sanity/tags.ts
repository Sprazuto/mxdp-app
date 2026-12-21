// Cache tags attached to the Sanity fetches in queries.ts (via `next.tags`).
// POST /api/revalidate maps an incoming webhook document `_type` back to the
// tag(s) that need revalidation, so each Sanity type expires only the fetches
// that read it.
export const SANITY_TAGS = {
  homePage: 'sanity:homePage',
  siteSettings: 'sanity:siteSettings',
  program: 'sanity:program',
  facility: 'sanity:facility',
  teacher: 'sanity:teacher',
  legalDocument: 'sanity:legalDocument',
} as const

export type SanityTagType = keyof typeof SANITY_TAGS

export function isSanityTagType(type: unknown): type is SanityTagType {
  return typeof type === 'string' && type in SANITY_TAGS
}

export function tagsForType(type: unknown): string[] {
  return isSanityTagType(type) ? [SANITY_TAGS[type]] : []
}
