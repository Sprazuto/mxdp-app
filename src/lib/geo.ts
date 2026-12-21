/* The school's verified coordinates — from its official Sekolah Kita
   Kemendikdasmen profile (matches siteSettings.mapsUrl CID
   2532112295520695233). Shared by the Leaflet locator map and the JSON-LD
   geo block so the two never disagree; a fresh client deploy overrides both
   with NEXT_PUBLIC_SITE_LATITUDE / NEXT_PUBLIC_SITE_LONGITUDE. */
const envLat = Number.parseFloat(process.env.NEXT_PUBLIC_SITE_LATITUDE ?? '')
const envLng = Number.parseFloat(process.env.NEXT_PUBLIC_SITE_LONGITUDE ?? '')

export const SCHOOL_LOCATION = {
  latitude: Number.isFinite(envLat) ? envLat : -7.0906336,
  longitude: Number.isFinite(envLng) ? envLng : 107.7133233,
} as const
