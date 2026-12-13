import type { Metadata, Viewport } from 'next'
import { Fredoka, Nunito } from 'next/font/google'
import './globals.css'
import { EducationalOrganizationJsonLd } from '@/components/JsonLd'

const fredoka = Fredoka({
  variable: '--font-display',
  subsets: ['latin'],
})

const nunito = Nunito({
  variable: '--font-text',
  subsets: ['latin'],
})

export const metadata: Metadata = {
  metadataBase: new URL('https://mxdp.vercel.app'),
  title: {
    default: 'MXDP - Platform Pendidikan Terdepan Indonesia',
    template: '%s | MXDP',
  },
  description: 'Platform pendidikan terdepan untuk masa depan anak Indonesia. Program unggulan, guru berpengalaman, fasilitas lengkap, dan lingkungan belajar yang aman.',
  keywords: ['pendidikan', 'sekolah', 'program belajar', 'guru', 'fasilitas sekolah', 'anak Indonesia', 'TK', 'PAUD', 'playgroup', 'toddler'],
  authors: [{ name: 'MXDP' }],
  creator: 'MXDP',
  publisher: 'MXDP',
  robots: 'index, follow',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    locale: 'id_ID',
    url: 'https://mxdp.vercel.app',
    siteName: 'MXDP',
    title: 'MXDP - Platform Pendidikan Terdepan Indonesia',
    description: 'Platform pendidikan terdepan untuk masa depan anak Indonesia.',
    images: [
      {
        url: '/og-image.jpg',
        width: 1200,
        height: 630,
        alt: 'MXDP Platform Pendidikan',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'MXDP - Platform Pendidikan Terdepan Indonesia',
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
