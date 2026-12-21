import type { MetadataRoute } from 'next'
import { getSite } from '@/lib/site-server'

/* Served at /manifest.webmanifest by the App Router file convention. The
   name/short_name/theme follow the same per-client site resolution as the
   rest of the metadata, so one codebase stays installable under every
   client's brand. Icons are static files in /icons generated from the
   school's logo (see docs/PWA.md). */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const site = await getSite()
  return {
    id: '/',
    name: site.fullName,
    short_name: site.name,
    description: site.description,
    lang: 'id',
    dir: 'ltr',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#fbf7f1',
    theme_color: site.theme.sky,
    categories: ['education'],
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/maskable-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icons/maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  }
}
