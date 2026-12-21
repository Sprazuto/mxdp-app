import { getSite } from '@/lib/site-server'
import { getPrograms } from '@/lib/sanity'
import { SCHOOL_LOCATION } from '@/lib/geo'
import { schemaOpeningHours, schemaTelephones } from '@/lib/site'
import { programsFallback } from '@/content/defaults'
import type { Program } from '@/types'

interface JsonLdProps {
  data: Record<string, unknown>
}

/* Server-rendered so structured data is present in the initial HTML.
   '<' is escaped per the Next.js JSON-LD guide (XSS-safe embedding). */
export function JsonLd({ data }: JsonLdProps) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, '\\u003c'),
      }}
    />
  )
}

/* Only facts published on the site or set in the CMS: name, URL, logo,
   description, plus the same program offerings the homepage renders (CMS
   programs, falling back to the template placeholders when Sanity is empty)
   and contact channels/social profiles when the owner provides them.
   Geo/hasMap ride on a published mapsUrl, openingHours only emits when the
   free-text field parses, and founding date stays omitted until a real
   value exists. */
export async function EducationalOrganizationJsonLd() {
  const [site, cmsPrograms] = await Promise.all([
    getSite(),
    getPrograms().catch(() => [] as Program[]),
  ])
  const programs = cmsPrograms.length ? cmsPrograms : programsFallback
  const sameAs = Object.values(site.social)
  const telephones = schemaTelephones(site.phone)
  const openingHours = schemaOpeningHours(site.hours)
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'EducationalOrganization',
    name: site.fullName,
    url: site.url,
    logo: site.logoUrl ?? `${site.url}/logo.png`,
    image: site.seo.ogImageUrl ?? `${site.url}/opengraph-image`,
    description: site.description,
    ...(site.email ? { email: site.email } : {}),
    ...(telephones.length ? { telephone: telephones } : {}),
    ...(site.address
      ? {
          address: {
            '@type': 'PostalAddress',
            streetAddress: site.address,
            addressCountry: 'ID',
          },
        }
      : {}),
    /* Location facts ride on the published maps listing: no mapsUrl means
       the deploy never pinned a place, so geo/hasMap stay out. */
    ...(site.mapsUrl
      ? {
          hasMap: site.mapsUrl,
          geo: {
            '@type': 'GeoCoordinates',
            latitude: SCHOOL_LOCATION.latitude,
            longitude: SCHOOL_LOCATION.longitude,
          },
        }
      : {}),
    ...(openingHours.length ? { openingHours } : {}),
    ...(sameAs.length ? { sameAs } : {}),
    slogan: site.tagline,
    hasOfferCatalog: {
      '@type': 'OfferCatalog',
      name: 'Program Pendidikan',
      itemListElement: programs.map((program: Program) => ({
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Course',
          name: program.title,
          description: program.shortDescription,
          provider: { '@type': 'EducationalOrganization', name: site.fullName },
        },
      })),
    },
  }

  return <JsonLd data={jsonLd} />
}
