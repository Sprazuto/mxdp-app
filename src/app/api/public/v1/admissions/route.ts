import { publicApiMethods } from '@/lib/public-api'
import { toPublicAdmission } from '@/lib/public-api/serializers'
import { resolveHomePage } from '@/content/defaults'
import { getHomePage } from '@/lib/sanity'
import { getSite } from '@/lib/site-server'

/* GET /api/public/v1/admissions — the admission section the homepage
   renders (steps, requirements, schedule/fee notes) plus the public
   contact channels applications are steered to. See docs/PUBLIC-API.md. */
export const { GET, HEAD, OPTIONS, POST, PUT, PATCH, DELETE } = publicApiMethods(
  'admissions',
  async () => {
    const [homeDoc, site] = await Promise.all([
      getHomePage().catch(() => null),
      getSite(),
    ])
    const home = resolveHomePage(homeDoc)
    return toPublicAdmission(home.admission, site, home)
  }
)
