import { MetadataRoute } from 'next'
import { SITE } from '@/lib/site'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/studio/', '/admin/', '/staf/', '/dasbor/'],
    },
    sitemap: `${SITE.url}/sitemap.xml`,
  }
}
