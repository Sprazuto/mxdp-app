import type { HomeIconKey } from '@/content/icons'
import type { SanityImage } from '@/lib/sanity/client'

export interface SiteThemeSettings {
  pink?: string | null
  peach?: string | null
  mint?: string | null
  sky?: string | null
  lav?: string | null
}

export interface SiteSettings {
  _id: string
  siteName?: string | null
  tagline?: string | null
  siteDescription?: string | null
  logo?: SanityImage | null
  favicon?: SanityImage | null
  theme?: SiteThemeSettings | null
  contactEmail?: string | null
  contactPhone?: string | null
  whatsappNumber?: string | null
  address?: string | null
  mapsUrl?: string | null
  operatingHours?: string | null
  socialMedia?: {
    instagram?: string | null
    facebook?: string | null
    youtube?: string | null
    tiktok?: string | null
  } | null
  seo?: {
    defaultTitle?: string | null
    defaultDescription?: string | null
    ogImage?: SanityImage | null
  } | null
}

export interface Program {
  _id: string
  title: string
  slug: { current: string }
  shortDescription: string
  fullDescription: SanityBlockContent
  thumbnail: SanityImage
  duration: string
  ageGroup: string
  features: string[]
  /* Optional operational info — Studio-editable; renders only when filled. */
  schedule?: string | null
  fee?: string | null
  requirements?: string[] | null
  isActive: boolean
  order: number
}

/* Internal provenance marker — set in Studio to tell generic contoh
   (placeholder awaiting owner data) apart from owner-verified content.
   Studio-only: resolvers strip it before render and the public site never
   displays it. */
export type ContentProvenance = 'contoh' | 'terverifikasi'

export interface Facility {
  _id: string
  name: string
  slug: { current: string }
  description: SanityBlockContent
  thumbnail: SanityImage
  gallery: SanityImage[]
  features: string[]
  hasCctv: boolean
  order: number
}

export interface Teacher {
  _id: string
  name: string
  slug: { current: string }
  role: string
  bio: SanityBlockContent
  photo: SanityImage
  education: string[]
  experience: string[]
  specialties: string[]
  socialMedia?: {
    linkedin?: string
    instagram?: string
  }
  provenance?: ContentProvenance | null
  order: number
}

/* A Sanity `file` asset as projected by the legalDocument GROQ query —
   `asset->` dereferences the file document (PDF or image) the owner
   uploaded in Studio. */
export interface SanityFileAsset {
  url?: string | null
  originalFilename?: string | null
  size?: number | null
  mimeType?: string | null
  extension?: string | null
}

export interface LegalDocument {
  _id: string
  title?: string | null
  summary?: string | null
  documentNumber?: string | null
  issuer?: string | null
  issuedDate?: string | null
  /* The real document the owner uploaded. Empty until then — the public
     card falls back to a generated ringkasan PDF of the registry fields. */
  file?: { asset?: SanityFileAsset | null } | null
  order?: number | null
  provenance?: ContentProvenance | null
}

/* Resolved render shape for /legalitas — provenance stripped, blank values
   collapsed to null, file flattened to a downloadable URL. */
export interface LegalDocumentItem {
  id: string
  title: string
  summary: string | null
  documentNumber: string | null
  issuer: string | null
  issuedDate: string | null
  fileUrl: string | null
  fileName: string | null
}

export interface ContactFormData {
  name: string
  email: string
  phone: string
  subject: string
  message: string
}

export interface SanityBlockContent {
  _type: 'array'
  _ref?: string
  [key: string]: unknown
}

export interface SEOProps {
  title?: string
  description?: string
  ogImage?: SanityImage
  noIndex?: boolean
  noFollow?: boolean
}
/* ----------------------------------- Home page ------------------------ */
/* `HomePage` mirrors the Sanity `homePage` singleton: every field optional so
   partial documents merge cleanly over HOME_PAGE_DEFAULTS. `HomePageContent`
   is the resolved shape the public page renders — all strings present, icon
   keys already validated. `{site}` inside copy is replaced with the site name
   and `*teks*` renders as <em>. */
export interface HomePageHero {
  badge?: string | null
  title?: string | null
  lede?: string | null
  primaryCta?: string | null
  secondaryCta?: string | null
  cue?: string | null
  scrollHint?: string | null
}

export interface HomePagePillarItem {
  icon?: string | null
  title?: string | null
  description?: string | null
  footnote?: string | null
}

export interface HomePagePhilosophy {
  label?: string | null
  title?: string | null
  body?: string | null
  quote?: string | null
  quoteAttribution?: string | null
  pillars?: HomePagePillarItem[] | null
}

export interface HomePageProfileFact {
  value?: string | null
  label?: string | null
}

export interface HomePageProfile {
  label?: string | null
  title?: string | null
  body?: string | null
  image?: SanityImage | null
  facts?: HomePageProfileFact[] | null
}

export interface HomePagePrograms {
  label?: string | null
  title?: string | null
  body?: string | null
  scrollHint?: string | null
  cardCta?: string | null
  ctaTitle?: string | null
  ctaBody?: string | null
  ctaButton?: string | null
}

export interface HomePageEnvironmentItem {
  icon?: string | null
  name?: string | null
  description?: string | null
  image?: SanityImage | null
  provenance?: ContentProvenance | null
}

export interface HomePageEnvironment {
  label?: string | null
  title?: string | null
  body?: string | null
  note?: string | null
  items?: HomePageEnvironmentItem[] | null
}

export interface HomePageEducators {
  label?: string | null
  title?: string | null
  body?: string | null
}

export interface HomePageSafetyItem {
  icon?: string | null
  title?: string | null
  description?: string | null
  provenance?: ContentProvenance | null
}

export interface HomePageSafety {
  label?: string | null
  title?: string | null
  lede?: string | null
  items?: HomePageSafetyItem[] | null
}

export interface HomePageStep {
  title?: string | null
  description?: string | null
}

export interface HomePageAdmission {
  label?: string | null
  title?: string | null
  body?: string | null
  steps?: HomePageStep[] | null
  whatsappStep?: HomePageStep | null
  hoursLabel?: string | null
  phoneLabel?: string | null
  emailLabel?: string | null
  addressLabel?: string | null
  whatsappLabel?: string | null
  mapsLabel?: string | null
  emptyNote?: string | null
  /* Optional operational info — renders only when filled. */
  requirements?: string[] | null
  scheduleNote?: string | null
  feeNote?: string | null
}

export interface HomePageClosing {
  title?: string | null
  lede?: string | null
  primaryCta?: string | null
  whatsappCta?: string | null
}

export interface HomePageWhatsapp {
  visitMessage?: string | null
  contactMessage?: string | null
}

export interface HomePage {
  _id: string
  hero?: HomePageHero | null
  philosophy?: HomePagePhilosophy | null
  profile?: HomePageProfile | null
  programs?: HomePagePrograms | null
  environment?: HomePageEnvironment | null
  educators?: HomePageEducators | null
  safety?: HomePageSafety | null
  admission?: HomePageAdmission | null
  closing?: HomePageClosing | null
  whatsapp?: HomePageWhatsapp | null
}

export interface HomeProfileFact {
  value: string
  label: string
}

export interface HomePillar {
  icon: HomeIconKey
  title: string
  description: string
  footnote: string
}

export interface HomeEnvironmentItem {
  icon: HomeIconKey
  name: string
  description: string
  image?: SanityImage | null
}

export interface HomeSafetyItem {
  icon: HomeIconKey
  title: string
  description: string
}

export interface HomeStep {
  title: string
  description: string
}

export interface HomePageContent {
  hero: {
    badge: string
    title: string
    lede: string
    primaryCta: string
    secondaryCta: string
    cue: string
    scrollHint: string
  }
  philosophy: {
    label: string
    title: string
    body: string
    quote: string
    quoteAttribution: string
    pillars: HomePillar[]
  }
  /* Optional section — null until the school publishes real profile data;
     the page renders nothing for it. */
  profile: {
    label: string
    title: string
    body: string
    image: SanityImage | null
    facts: HomeProfileFact[]
  } | null
  programs: {
    label: string
    title: string
    body: string
    scrollHint: string
    cardCta: string
    ctaTitle: string
    ctaBody: string
    ctaButton: string
  }
  environment: {
    label: string
    title: string
    body: string
    note: string
    items: HomeEnvironmentItem[]
  }
  educators: {
    label: string
    title: string
    body: string
  }
  safety: {
    label: string
    title: string
    lede: string
    items: HomeSafetyItem[]
  }
  admission: {
    label: string
    title: string
    body: string
    steps: HomeStep[]
    whatsappStep: HomeStep
    hoursLabel: string
    phoneLabel: string
    emailLabel: string
    addressLabel: string
    whatsappLabel: string
    mapsLabel: string
    emptyNote: string
    requirements: string[]
    scheduleNote: string | null
    feeNote: string | null
  }
  closing: {
    title: string
    lede: string
    primaryCta: string
    whatsappCta: string
  }
  whatsapp: {
    visitMessage: string
    contactMessage: string
  }
}
/* --------------------------------- ScrollCraft engine ---------------- */
export interface ScrollCraftApi {
  layout: () => void
  read: () => void
  acts: unknown[]
  worlds: unknown[]
  clips: unknown[]
  lerp: number
  destroy: () => void
}

export interface ScrollCraftGlobal {
  mount: (root: Document | Element | string, opts?: Record<string, unknown>) => ScrollCraftApi
  instances: ScrollCraftApi[]
  reduce: boolean
}

declare global {
  interface Window {
    ScrollCraft?: ScrollCraftGlobal
  }
}
