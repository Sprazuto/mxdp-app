import { MetadataRoute } from 'next'
import { SITE } from '@/lib/site'

/* The public site is a landing page at '/' plus the always-available
   /legalitas documents page (which renders an empty state until the owner
   publishes legalDocument docs); the Sanity studio under /studio is
   intentionally excluded. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: SITE.url,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 1,
    },
    {
      url: `${SITE.url}/legalitas`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.5,
    },
  ]
}
