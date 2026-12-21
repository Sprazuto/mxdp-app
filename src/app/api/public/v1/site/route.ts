import { publicApiMethods } from '@/lib/public-api'
import { toPublicSite } from '@/lib/public-api/serializers'
import { getSite } from '@/lib/site-server'

/* GET /api/public/v1/site — the merged public site identity (CMS
   siteSettings over the white-label defaults), exactly what the pages
   render. Read-only, rate-limited, ETag-cached. See docs/PUBLIC-API.md. */
export const { GET, HEAD, OPTIONS, POST, PUT, PATCH, DELETE } = publicApiMethods(
  'site',
  async () => toPublicSite(await getSite())
)
