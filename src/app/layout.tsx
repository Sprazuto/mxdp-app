import type { Metadata, Viewport } from 'next'
import { Fredoka, Nunito } from 'next/font/google'
import './globals.css'
import { EducationalOrganizationJsonLd } from '@/components/JsonLd'
import { getSite } from '@/lib/site-server'

const fredoka = Fredoka({
  variable: '--font-display',
  subsets: ['latin'],
})

const nunito = Nunito({
  variable: '--font-text',
  subsets: ['latin'],
})

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite()
  const title = site.seo.title ?? `${site.fullName} - ${site.tagline}`
  const description = site.seo.description ?? site.description
  const images = site.seo.ogImageUrl
    ? [{ url: site.seo.ogImageUrl }]
    : [{ url: '/og-image.jpg', width: 1200, height: 630, alt: title }]
  return {
    metadataBase: new URL(site.url),
    title: {
      default: title,
      template: `%s | ${site.name}`,
    },
    description,
    keywords: ['pendidikan', 'sekolah', 'program belajar', 'guru', 'fasilitas sekolah', 'anak Indonesia', 'TK', 'PAUD', 'playgroup', 'toddler'],
    authors: [{ name: site.name }],
    creator: site.name,
    publisher: site.name,
    robots: 'index, follow',
    alternates: {
      canonical: '/',
    },
    openGraph: {
      type: 'website',
      locale: 'id_ID',
      url: site.url,
      siteName: site.name,
      title,
      description,
      images,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [images[0].url],
    },
    /* Rendered only when GOOGLE_SITE_VERIFICATION is set at build/deploy
       time; the resolver skips undefined values so no placeholder meta
       is emitted. */
    verification: {
      google: process.env.GOOGLE_SITE_VERIFICATION,
    },
  }
}

export const viewport: Viewport = {
  themeColor: '#fbf7f1',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" className={`${fredoka.variable} ${nunito.variable}`}>
      <body>
        <EducationalOrganizationJsonLd />
        {children}
      </body>
    </html>
  )
}
