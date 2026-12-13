import { getSite } from '@/lib/site-server'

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
   description, the four program offerings shown on the homepage, plus
   contact channels and social profiles when the owner provides them.
   Geo and founding date stay omitted until real values exist. */
export async function EducationalOrganizationJsonLd() {
  const site = await getSite()
  const sameAs = Object.values(site.social)
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'EducationalOrganization',
    name: site.fullName,
    url: site.url,
    logo: site.logoUrl ?? `${site.url}/logo.png`,
    image: site.seo.ogImageUrl ?? `${site.url}/opengraph-image`,
    description: site.description,
    ...(site.email ? { email: site.email } : {}),
    ...(site.phone ? { telephone: site.phone } : {}),
    ...(site.address
      ? { address: { '@type': 'PostalAddress', streetAddress: site.address } }
      : {}),
    ...(sameAs.length ? { sameAs } : {}),
    slogan: 'Pendidikan Berkualitas untuk Masa Depan Cerah',
    hasOfferCatalog: {
      '@type': 'OfferCatalog',
      name: 'Program Pendidikan',
      itemListElement: [
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Course',
            name: 'Toddler Class',
            description: 'Program bermain terpandu untuk anak usia 1-3 tahun yang menstimulasi motorik, sensorik, dan bahasa awal.',
            provider: { '@type': 'EducationalOrganization', name: site.fullName },
          },
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Course',
            name: 'Playgroup',
            description: 'Program persiapan sekolah untuk anak usia 2-4 tahun dengan fokus pada kemandirian, sosialisasi, dan kognitif dasar.',
            provider: { '@type': 'EducationalOrganization', name: site.fullName },
          },
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Course',
            name: 'TK A (Kelompok A)',
            description: 'Program Pendidikan Anak Usia Dini tingkat pertama untuk anak usia 4-5 tahun dengan pembelajaran tematik dan bermain bermakna.',
            provider: { '@type': 'EducationalOrganization', name: site.fullName },
          },
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Course',
            name: 'TK B (Kelompok B)',
            description: 'Program persiapan sekolah dasar untuk anak usia 5-6 tahun dengan fokus kesiapan akademik & sosial-emosional.',
            provider: { '@type': 'EducationalOrganization', name: site.fullName },
          },
        },
      ],
    },
  }

  return <JsonLd data={jsonLd} />
}
