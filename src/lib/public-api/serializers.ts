import type { SiteInfo } from '../site.ts'
import type { HomeStep, Program } from '@/types'
import type { HomePageContent } from '@/types'
import { phoneEntries, whatsappHref } from '../site.ts'

/* Serializers that project the same resolved data the public pages render
   into the stable JSON shapes of /api/public/v1. Two rules:

   1. Copy is finalized the way the page renders it — `{site}` interpolated
      with the site name and `*emphasis*` markers stripped (the page turns
      them into <em>; API consumers get clean plain text).
   2. Internal/provenance fields are dropped, never passed through: no
      `_id`, `_type`, `_ref`, `isActive`, `order`, raw Sanity image objects,
      or Portable Text blocks. Images leave as resolved CDN URLs only.

   Pure on purpose — Sanity image resolution happens in the routes and is
   passed in as data, so these stay testable without next-sanity. */

function finalize(text: string | null | undefined, siteName: string): string | null {
  if (text == null) return null
  return text.replaceAll('{site}', siteName).replaceAll('*', '')
}

function finalizeString(text: string, siteName: string): string {
  return finalize(text, siteName) ?? ''
}

export interface PublicSite {
  name: string
  fullName: string
  tagline: string
  url: string
  description: string
  contact: {
    email: string | null
    phone: string | null
    phones: { label: string; tel: string | null }[]
    whatsappNumber: string | null
    address: string | null
    mapsUrl: string | null
    hours: string | null
  }
  media: {
    logoUrl: string | null
    faviconUrl: string | null
  }
  theme: SiteInfo['theme']
  social: SiteInfo['social']
  seo: {
    title: string | null
    description: string | null
    ogImageUrl: string | null
  }
}

export function toPublicSite(site: SiteInfo): PublicSite {
  return {
    name: site.name,
    fullName: site.fullName,
    tagline: site.tagline,
    url: site.url,
    description: site.description,
    contact: {
      email: site.email,
      phone: site.phone,
      phones: phoneEntries(site.phone),
      whatsappNumber: site.whatsappNumber,
      address: site.address,
      mapsUrl: site.mapsUrl,
      hours: site.hours,
    },
    media: {
      logoUrl: site.logoUrl,
      faviconUrl: site.faviconUrl,
    },
    theme: site.theme,
    social: site.social,
    seo: {
      title: site.seo.title,
      description: site.seo.description,
      ogImageUrl: site.seo.ogImageUrl,
    },
  }
}

export interface PublicProgram {
  title: string
  slug: string
  shortDescription: string
  ageGroup: string
  duration: string
  features: string[]
  schedule: string | null
  fee: string | null
  requirements: string[]
  imageUrl: string | null
}

/* `imageUrl` is resolved by the route (urlFor needs the configured Sanity
   client); null is the honest value for placeholder/unconfigured images. */
export function toPublicProgram(
  program: Program,
  siteName: string,
  imageUrl: string | null
): PublicProgram {
  return {
    title: finalizeString(program.title, siteName),
    slug: program.slug.current,
    shortDescription: finalizeString(program.shortDescription, siteName),
    ageGroup: finalizeString(program.ageGroup, siteName),
    duration: finalizeString(program.duration, siteName),
    features: (program.features ?? [])
      .map((f) => finalize(f, siteName)?.trim())
      .filter((f): f is string => Boolean(f)),
    schedule: finalize(program.schedule, siteName),
    fee: finalize(program.fee, siteName),
    requirements: (program.requirements ?? [])
      .map((r) => finalize(r, siteName)?.trim())
      .filter((r): r is string => Boolean(r)),
    imageUrl,
  }
}

export interface PublicAdmission {
  label: string
  title: string
  body: string
  /* The exact step list the page shows: the WhatsApp first step replaces
     the generic first step only when a WhatsApp number is configured. */
  steps: { title: string; description: string }[]
  requirements: string[]
  scheduleNote: string | null
  feeNote: string | null
  labels: {
    hours: string
    phone: string
    email: string
    address: string
    whatsapp: string
    maps: string
  }
  emptyNote: string
  contact: {
    hours: string | null
    phone: string | null
    phones: { label: string; tel: string | null }[]
    email: string | null
    address: string | null
    whatsappNumber: string | null
    whatsappVisitUrl: string | null
    mapsUrl: string | null
  }
}

export function toPublicAdmission(
  admission: HomePageContent['admission'],
  site: SiteInfo,
  home: HomePageContent
): PublicAdmission {
  const siteName = site.name
  const fill = (text: string) => finalizeString(text, siteName)

  /* Mirrors the homepage rule: when WhatsApp is configured the CMS
     whatsappStep leads the list, replacing the generic first step. */
  const steps: HomeStep[] = site.whatsappNumber
    ? [admission.whatsappStep, ...admission.steps.slice(1)]
    : admission.steps

  return {
    label: fill(admission.label),
    title: fill(admission.title),
    body: fill(admission.body),
    steps: steps.map((s) => ({ title: fill(s.title), description: fill(s.description) })),
    requirements: admission.requirements.map(fill),
    scheduleNote: finalize(admission.scheduleNote, siteName),
    feeNote: finalize(admission.feeNote, siteName),
    labels: {
      hours: fill(admission.hoursLabel),
      phone: fill(admission.phoneLabel),
      email: fill(admission.emailLabel),
      address: fill(admission.addressLabel),
      whatsapp: fill(admission.whatsappLabel),
      maps: fill(admission.mapsLabel),
    },
    emptyNote: fill(admission.emptyNote),
    contact: {
      hours: site.hours,
      phone: site.phone,
      phones: phoneEntries(site.phone),
      email: site.email,
      address: site.address,
      whatsappNumber: site.whatsappNumber,
      whatsappVisitUrl: whatsappHref(site, fill(home.whatsapp.visitMessage)),
      mapsUrl: site.mapsUrl,
    },
  }
}
