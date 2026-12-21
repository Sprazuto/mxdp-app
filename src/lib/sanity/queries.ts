import { sanityClient, isSanityConfigured } from './client'
import { urlFor } from './client'
import { SANITY_TAGS } from './tags'
import type { HomePage } from '@/types'

const cacheOptions = (tags: string[]) => ({ next: { revalidate: 3600, tags } })
const homePageCache = cacheOptions([SANITY_TAGS.homePage])
const siteSettingsCache = cacheOptions([SANITY_TAGS.siteSettings])
const programCache = cacheOptions([SANITY_TAGS.program])
const facilityCache = cacheOptions([SANITY_TAGS.facility])
const teacherCache = cacheOptions([SANITY_TAGS.teacher])
const legalDocumentCache = cacheOptions([SANITY_TAGS.legalDocument])

export async function getHomePage(): Promise<HomePage | null> {
  if (!isSanityConfigured() || !sanityClient) return null
  return sanityClient.fetch<HomePage | null>(`*[_type == "homePage"][0] {
    _id,
    hero,
    philosophy,
    profile,
    programs,
    environment,
    educators,
    safety,
    admission,
    closing,
    whatsapp
  }`, {}, homePageCache)
}

export async function getSiteSettings() {
  if (!isSanityConfigured() || !sanityClient) return null
  return sanityClient.fetch(`*[_type == "siteSettings"][0] {
    _id,
    siteName,
    tagline,
    siteDescription,
    logo,
    favicon,
    theme,
    contactEmail,
    contactPhone,
    whatsappNumber,
    address,
    mapsUrl,
    operatingHours,
    socialMedia,
    seo
  }`, {}, siteSettingsCache)
}

export async function getPrograms() {
  if (!isSanityConfigured() || !sanityClient) return []
  return sanityClient.fetch(`*[_type == "program" && isActive == true] | order(order asc) {
    _id,
    title,
    slug,
    shortDescription,
    fullDescription,
    thumbnail,
    duration,
    ageGroup,
    features,
    schedule,
    fee,
    requirements,
    isActive,
    order
  }`, {}, programCache)
}

export async function getProgramBySlug(slug: string) {
  if (!isSanityConfigured() || !sanityClient) return null
  return sanityClient.fetch(`*[_type == "program" && slug.current == $slug][0] {
    _id,
    title,
    slug,
    shortDescription,
    fullDescription,
    thumbnail,
    duration,
    ageGroup,
    features,
    schedule,
    fee,
    requirements,
    isActive,
    order
  }`, { slug }, programCache)
}

export async function getFacilities() {
  if (!isSanityConfigured() || !sanityClient) return []
  return sanityClient.fetch(`*[_type == "facility"] | order(order asc) {
    _id,
    name,
    slug,
    description,
    thumbnail,
    gallery,
    features,
    hasCctv,
    order
  }`, {}, facilityCache)
}

export async function getFacilityBySlug(slug: string) {
  if (!isSanityConfigured() || !sanityClient) return null
  return sanityClient.fetch(`*[_type == "facility" && slug.current == $slug][0] {
    _id,
    name,
    slug,
    description,
    thumbnail,
    gallery,
    features,
    hasCctv,
    order
  }`, { slug }, facilityCache)
}

export async function getTeachers() {
  if (!isSanityConfigured() || !sanityClient) return []
  return sanityClient.fetch(`*[_type == "teacher"] | order(order asc) {
    _id,
    name,
    slug,
    role,
    bio,
    photo,
    education,
    experience,
    specialties,
    socialMedia,
    order
  }`, {}, teacherCache)
}

export async function getTeacherBySlug(slug: string) {
  if (!isSanityConfigured() || !sanityClient) return null
  return sanityClient.fetch(`*[_type == "teacher" && slug.current == $slug][0] {
    _id,
    name,
    slug,
    role,
    bio,
    photo,
    education,
    experience,
    specialties,
    socialMedia,
    order
  }`, { slug }, teacherCache)
}

export async function getLegalDocuments() {
  if (!isSanityConfigured() || !sanityClient) return []
  return sanityClient.fetch(`*[_type == "legalDocument"] | order(order asc) {
    _id,
    title,
    summary,
    documentNumber,
    issuer,
    issuedDate,
    file {
      asset-> {
        url,
        originalFilename,
        size,
        mimeType,
        extension
      }
    },
    order
  }`, {}, legalDocumentCache)
}

export { urlFor }