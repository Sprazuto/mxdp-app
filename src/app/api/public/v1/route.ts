import { PUBLIC_API_VERSION, publicApiMethods } from '@/lib/public-api'
import { resolveSiteUrl } from '@/lib/site'

/* GET /api/public/v1 — machine-readable index of the public API so
   integrators can discover the surface without docs. */
export const { GET, HEAD, OPTIONS, POST, PUT, PATCH, DELETE } = publicApiMethods(
  'index',
  async () => {
    const base = resolveSiteUrl()
    return {
      version: PUBLIC_API_VERSION,
      endpoints: [
        {
          path: '/api/public/v1/site',
          url: `${base}/api/public/v1/site`,
          description: 'Public site identity, contact channels, theme, social and SEO metadata.',
        },
        {
          path: '/api/public/v1/programs',
          url: `${base}/api/public/v1/programs`,
          description: 'Active education programs as listed on the homepage.',
        },
        {
          path: '/api/public/v1/admissions',
          url: `${base}/api/public/v1/admissions`,
          description: 'Admission steps, requirements, schedule/fee notes and contact channels.',
        },
      ],
    }
  }
)
