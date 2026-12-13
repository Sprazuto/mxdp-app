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

/* Only facts already published on the site: name, URL, logo, description,
   and the four program offerings shown on the homepage. Address, geo,
   phone/email, social handles, and founding date were placeholders and are
   intentionally omitted until the owner verifies real values. */
export function EducationalOrganizationJsonLd() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'EducationalOrganization',
    name: 'MXDP Edukasi',
    alternateName: 'MXDP',
    url: 'https://mxdp.vercel.app',
    logo: 'https://mxdp.vercel.app/logo.png',
    image: 'https://mxdp.vercel.app/og-image.jpg',
    description: 'Platform pendidikan terdepan untuk masa depan anak Indonesia. Program unggulan, guru berpengalaman, fasilitas lengkap, dan lingkungan belajar yang aman.',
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
            provider: { '@type': 'EducationalOrganization', name: 'MXDP Edukasi' },
          },
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Course',
            name: 'Playgroup',
            description: 'Program persiapan sekolah untuk anak usia 2-4 tahun dengan fokus pada kemandirian, sosialisasi, dan kognitif dasar.',
            provider: { '@type': 'EducationalOrganization', name: 'MXDP Edukasi' },
          },
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Course',
            name: 'TK A (Kelompok A)',
            description: 'Program Pendidikan Anak Usia Dini tingkat pertama untuk anak usia 4-5 tahun dengan pembelajaran tematik dan bermain bermakna.',
            provider: { '@type': 'EducationalOrganization', name: 'MXDP Edukasi' },
          },
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Course',
            name: 'TK B (Kelompok B)',
            description: 'Program persiapan sekolah dasar untuk anak usia 5-6 tahun dengan fokus kesiapan akademik & sosial-emosional.',
            provider: { '@type': 'EducationalOrganization', name: 'MXDP Edukasi' },
          },
        },
      ],
    },
  }

  return <JsonLd data={jsonLd} />
}
