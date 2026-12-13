import type { Metadata, Viewport } from 'next'
import { Fredoka, Nunito } from 'next/font/google'
import './globals.css'
import { EducationalOrganizationJsonLd } from '@/components/JsonLd'
import { SITE } from '@/lib/site'

const fredoka = Fredoka({
  variable: '--font-display',
  subsets: ['latin'],
})

const nunito = Nunito({
  variable: '--font-text',
  subsets: ['latin'],
})

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: {
    default: `${SITE.fullName} - ${SITE.tagline}`,
    template: `%s | ${SITE.name}`,
  },
  description: 'Platform pendidikan terdepan untuk masa depan anak Indonesia. Program unggulan, guru berpengalaman, fasilitas lengkap, dan lingkungan belajar yang aman.',
  keywords: ['pendidikan', 'sekolah', 'program belajar', 'guru', 'fasilitas sekolah', 'anak Indonesia', 'TK', 'PAUD', 'playgroup', 'toddler'],
  authors: [{ name: SITE.name }],
  creator: SITE.name,
  publisher: SITE.name,
  robots: 'index, follow',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    locale: 'id_ID',
    url: SITE.url,
    siteName: SITE.name,
    title: `${SITE.fullName} - ${SITE.tagline}`,
    description: 'Platform pendidikan terdepan untuk masa depan anak Indonesia.',
    images: [
      {
        url: '/og-image.jpg',
        width: 1200,
        height: 630,
        alt: `${SITE.fullName} - ${SITE.tagline}`,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${SITE.fullName} - ${SITE.tagline}`,
    description: 'Platform pendidikan terdepan untuk masa depan anak Indonesia.',
    images: ['/og-image.jpg'],
  },
  /* Rendered only when GOOGLE_SITE_VERIFICATION is set at build/deploy time;
     the resolver skips undefined values so no placeholder meta is emitted. */
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION,
  },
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
