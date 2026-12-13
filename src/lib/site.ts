import type { SiteSettings } from '@/types'

/**
 * Public site facts.
 * No official email, phone, WhatsApp, address, or operating hours have been
 * provided or published in the configured CMS, so every contact channel is
 * null. Do not fill these in without owner-verified values.
 */
export const SITE = {
  name: 'Sekolah Ceria',
  fullName: 'Sekolah Ceria',
  tagline: 'Kelompok Bermain & Taman Kanak-Kanak',
  url: 'https://mxdp.vercel.app',
  description:
    'Platform pendidikan terdepan untuk masa depan anak Indonesia. Program unggulan, guru berpengalaman, fasilitas lengkap, dan lingkungan belajar yang aman.',
  email: null as string | null,
  phone: null as string | null,
  whatsappNumber: null as string | null,
  address: null as string | null,
  hours: null as string | null,
  demoForms: true,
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
  hours: string | null
  demoForms: boolean
  social: SiteSocial
  seo: {
    title: string | null
    description: string | null
    ogImageUrl: string | null
  }
}

const nonEmpty = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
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
    tagline: SITE.tagline,
    url: SITE.url,
    description: nonEmpty(cms?.siteDescription) ?? SITE.description,
    email: nonEmpty(cms?.contactEmail) ?? SITE.email,
    phone: nonEmpty(cms?.contactPhone) ?? SITE.phone,
    whatsappNumber: nonEmpty(cms?.whatsappNumber) ?? SITE.whatsappNumber,
    address: nonEmpty(cms?.address) ?? SITE.address,
    hours: nonEmpty(cms?.operatingHours) ?? SITE.hours,
    demoForms: SITE.demoForms,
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

export const NAV_LINKS = [
  { href: '#filosofi', label: 'Filosofi' },
  { href: '#program', label: 'Program' },
  { href: '#lingkungan', label: 'Lingkungan' },
  { href: '#pendidik', label: 'Pendidik' },
  { href: '#keamanan', label: 'Keamanan' },
  { href: '#admisi', label: 'Admisi' },
] as const
