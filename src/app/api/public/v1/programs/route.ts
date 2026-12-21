import { publicApiMethods } from '@/lib/public-api'
import { toPublicProgram } from '@/lib/public-api/serializers'
import { resolvePrograms } from '@/content/defaults'
import { getPrograms, urlFor } from '@/lib/sanity'
import { getSite } from '@/lib/site-server'
import type { Program } from '@/types'

/* GET /api/public/v1/programs — the active program list as rendered on the
   homepage (CMS programs, or the neutral fallback set when the CMS is
   empty). Internal fields (_id, isActive, order, raw image refs) are
   stripped by the serializer. See docs/PUBLIC-API.md. */
export const { GET, HEAD, OPTIONS, POST, PUT, PATCH, DELETE } = publicApiMethods(
  'programs',
  async () => {
    const [cms, site] = await Promise.all([
      getPrograms().catch(() => [] as Program[]),
      getSite(),
    ])
    return resolvePrograms(cms).map((p) =>
      toPublicProgram(p, site.name, urlFor(p.thumbnail)?.url() ?? null)
    )
  }
)
