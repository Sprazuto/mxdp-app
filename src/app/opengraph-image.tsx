import { SITE } from '@/lib/site'
import { getSite } from '@/lib/site-server'
import { OG_SIZE, ogImageResponse } from './og-card'

export const alt = `${SITE.name} — ${SITE.tagline}`
export const size = OG_SIZE
export const contentType = 'image/png'

export default async function Image() {
  return ogImageResponse(await getSite())
}
