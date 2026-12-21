import { MetadataRoute } from 'next'
import { SITE } from '@/lib/site'

/* The site is currently a single public landing page at '/'; the Sanity
   studio under /studio is intentionally excluded. When real routes exist,
   add their URLs here. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: SITE.url,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 1,
    },
    {
      url: `${SITE.url}/galeri`,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 0.7,
    },
  ]
}
