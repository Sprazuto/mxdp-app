import { getSiteSettings } from '@/lib/sanity/queries'
import { urlFor } from '@/lib/sanity/client'
import { resolveSite } from '@/lib/site'
import type { SiteInfo } from '@/lib/site'
import type { SiteSettings } from '@/types'

/* Server-side entry point for the merged public site identity. Sanity
   failures and missing config fall through to the SITE defaults. */
export async function getSite(): Promise<SiteInfo> {
  const settings = (await getSiteSettings().catch(() => null)) as SiteSettings | null
  const site = resolveSite(settings)
  const ogImageUrl = settings?.seo?.ogImage ? urlFor(settings.seo.ogImage)?.url() : null
  if (ogImageUrl) site.seo.ogImageUrl = ogImageUrl
  site.logoUrl = settings?.logo ? urlFor(settings.logo)?.url() ?? null : null
  site.faviconUrl = settings?.favicon ? urlFor(settings.favicon)?.url() ?? null : null
  return site
}
