import { sanityClient, isSanityConfigured } from './client'
import { urlFor } from './client'
import type { HomePage } from '@/types'

const cacheOptions = { next: { revalidate: 3600 } }

export async function getHomePage(): Promise<HomePage | null> {
  if (!isSanityConfigured() || !sanityClient) return null
  return sanityClient.fetch<HomePage | null>(`*[_type == "homePage"][0] {
    _id,
    hero,
    philosophy,
    programs,
    environment,
    educators,
    safety,
    admission,
    closing,
    whatsapp
  }`, {}, cacheOptions)
}

export async function getSiteSettings() {
  if (!isSanityConfigured() || !sanityClient) return null
  return sanityClient.fetch(`*[_type == "siteSettings"][0] {
    _id,
    siteName,
    siteDescription,
    logo,
    favicon,
    theme,
    contactEmail,
    contactPhone,
    whatsappNumber,
    address,
    operatingHours,
    socialMedia,
    seo
  }`, {}, cacheOptions)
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
    isActive,
    order
  }`, {}, cacheOptions)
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
    isActive,
    order
  }`, { slug }, cacheOptions)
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
  }`, {}, cacheOptions)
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
  }`, { slug }, cacheOptions)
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
  }`, {}, cacheOptions)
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
  }`, { slug }, cacheOptions)
}

export { urlFor }