import type { SiteSettings } from '@/types'
import { resolveTheme } from './theme.ts'
import type { BrandTheme } from './theme.ts'

const nonEmpty = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

/* Canonical origin for metadataBase, canonical, robots, sitemap, JSON-LD and
   OG tags. Resolution order: explicit NEXT_PUBLIC_SITE_URL, then the Vercel
   project's production domain, then the local dev server. A bare hostname
   gets https:// and trailing slashes are stripped. */
function normalizeSiteUrl(raw: string): string {
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`
  return withScheme.replace(/\/+$/, '')
}

export function resolveSiteUrl(
  env: { readonly [key: string]: string | undefined } = process.env
): string {
  const explicit = nonEmpty(env.NEXT_PUBLIC_SITE_URL)
  if (explicit) return normalizeSiteUrl(explicit)
  const vercel = nonEmpty(env.VERCEL_PROJECT_PRODUCTION_URL)
  if (vercel) return normalizeSiteUrl(vercel)
  return 'http://localhost:3000'
}

/* Demo mode is ON unless NEXT_PUBLIC_DEMO_FORMS is exactly 'false'. Server
   API routes read the same SITE.demoForms value. */
export function resolveDemoForms(value: string | null | undefined): boolean {
  return value?.trim().toLowerCase() !== 'false'
}

const envSiteName = nonEmpty(process.env.NEXT_PUBLIC_SITE_NAME)

/**
 * Public site facts — the white-label defaults a fresh client deploy shows
 * before Sanity is filled. Name, tagline, URL and demo mode are overridable
 * via NEXT_PUBLIC_* env vars; everything else merges over these values.
 * No official email, phone, WhatsApp, address, or operating hours have been
 * provided or published in the configured CMS, so every contact channel is
 * null — except whatsappNumber, which the deploy owner can set without code
 * via NEXT_PUBLIC_WHATSAPP_NUMBER (international format, e.g. 628112153894;
 * a filled siteSettings.whatsappNumber in Studio always wins over env).
 * Do not fill the remaining channels in without owner-verified values.
 */
export const SITE = {
  name: envSiteName ?? 'Sekolah Ceria',
  fullName: envSiteName ?? 'Sekolah Ceria',
  tagline:
    nonEmpty(process.env.NEXT_PUBLIC_SITE_TAGLINE) ??
    'Kelompok Bermain & Taman Kanak-Kanak',
  url: resolveSiteUrl(),
  description:
    'Platform pendidikan terdepan untuk masa depan anak Indonesia. Program unggulan, guru berpengalaman, fasilitas lengkap, dan lingkungan belajar yang aman.',
  email: null as string | null,
  phone: null as string | null,
  whatsappNumber: nonEmpty(process.env.NEXT_PUBLIC_WHATSAPP_NUMBER),
  address: null as string | null,
  mapsUrl: null as string | null,
  hours: null as string | null,
  demoForms: resolveDemoForms(process.env.NEXT_PUBLIC_DEMO_FORMS),
} as const

export interface SiteSocial {
  instagram?: string
  facebook?: string
  youtube?: string
  tiktok?: string
}

export interface SiteInfo {
  name: string
  fullName: string
  tagline: string
  url: string
  description: string
  email: string | null
  phone: string | null
  whatsappNumber: string | null
  address: string | null
  mapsUrl: string | null
  hours: string | null
  demoForms: boolean
  logoUrl: string | null
  faviconUrl: string | null
  theme: BrandTheme
  social: SiteSocial
  seo: {
    title: string | null
    description: string | null
    ogImageUrl: string | null
  }
}

/* CMS siteSettings wins for every field it provides; blank or missing values
   fall back to SITE, so contact channels stay null until the owner publishes
   them in Studio. Pure on purpose — server code resolves images separately. */
export function resolveSite(cms: SiteSettings | null | undefined): SiteInfo {
  const name = nonEmpty(cms?.siteName) ?? SITE.name
  const social: SiteSocial = {}
  for (const key of ['instagram', 'facebook', 'youtube', 'tiktok'] as const) {
    const url = nonEmpty(cms?.socialMedia?.[key])
    if (url) social[key] = url
  }
  return {
    name,
    fullName: name,
    tagline: nonEmpty(cms?.tagline) ?? SITE.tagline,
    url: SITE.url,
    description: nonEmpty(cms?.siteDescription) ?? SITE.description,
    email: nonEmpty(cms?.contactEmail) ?? SITE.email,
    phone: nonEmpty(cms?.contactPhone) ?? SITE.phone,
    whatsappNumber: nonEmpty(cms?.whatsappNumber) ?? SITE.whatsappNumber,
    address: nonEmpty(cms?.address) ?? SITE.address,
    mapsUrl: nonEmpty(cms?.mapsUrl) ?? SITE.mapsUrl,
    hours: nonEmpty(cms?.operatingHours) ?? SITE.hours,
    demoForms: SITE.demoForms,
    logoUrl: null,
    faviconUrl: null,
    theme: resolveTheme(cms?.theme),
    social,
    seo: {
      title: nonEmpty(cms?.seo?.defaultTitle),
      description: nonEmpty(cms?.seo?.defaultDescription),
      ogImageUrl: null,
    },
  }
}

export function whatsappHref(
  site: { whatsappNumber: string | null },
  message: string
): string | null {
  if (!site.whatsappNumber) return null
  return `https://wa.me/${site.whatsappNumber}?text=${encodeURIComponent(message)}`
}

export interface PhoneEntry {
  /* segment text exactly as authored, e.g. "0811-2153-894 (Bu Fera)" */
  label: string
  /* digits (plus a leading +) for the tel: href; null when the segment
     carries no dialable number */
  tel: string | null
}

/* CMS contactPhone is free text and may hold several numbers separated by
   "/", ";" or "|". Each segment becomes its own tel: link — a single anchor
   wrapping the raw string dials nothing useful. A lone number returns one
   entry, so white-label sites keep the original rendering. */
export function phoneEntries(phone: string | null | undefined): PhoneEntry[] {
  if (!phone) return []
  return phone
    .split(/[/;|]+/)
    .map((segment) => segment.trim())
    .filter(Boolean)
    .map((label) => {
      const tel = label.replace(/[^\d+]/g, '')
      return { label, tel: tel.length >= 3 ? tel : null }
    })
}

export const NAV_LINKS = [
  { href: '#filosofi', label: 'Filosofi' },
  { href: '#program', label: 'Program' },
  { href: '#lingkungan', label: 'Lingkungan' },
  { href: '#pendidik', label: 'Pendidik' },
  { href: '#keamanan', label: 'Keamanan' },
  { href: '/galeri', label: 'Galeri' },
  { href: '#admisi', label: 'Admisi' },
] as const
