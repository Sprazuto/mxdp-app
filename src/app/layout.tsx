import type { Metadata, Viewport } from 'next'
import { Fredoka, Nunito } from 'next/font/google'
import './globals.css'
import { EducationalOrganizationJsonLd } from '@/components/JsonLd'
import { NavProgress } from '@/components/nav-progress'
import { ServiceWorkerRegister } from '@/components/service-worker-register'
import { getSite } from '@/lib/site-server'
import { themeToCssVars } from '@/lib/theme'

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
  /* Sanity seo.ogImage wins when set; otherwise the generated
     opengraph-image/twitter-image file conventions apply — so the `images`
     key is only emitted for the CMS override. */
  const images = site.seo.ogImageUrl ? { images: [{ url: site.seo.ogImageUrl }] } : {}
  return {
    metadataBase: new URL(site.url),
    icons: {
      icon: [{ url: site.faviconUrl ?? '/logo.png' }],
      apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180' }],
    },
    appleWebApp: {
      capable: true,
      title: site.name,
      statusBarStyle: 'default',
    },
    title: {
      default: title,
      template: `%s | ${site.name}`,
    },
    description,
    keywords: ['pendidikan anak usia dini', 'PAUD', 'montessori', 'kelompok bermain', 'KB', 'taman kanak-kanak', 'TK', 'persiapan masuk SD', 'sekolah', 'anak Indonesia'],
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
      ...images,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      ...(site.seo.ogImageUrl ? { images: [site.seo.ogImageUrl] } : {}),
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

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const site = await getSite()
  return (
    <html
      lang="id"
      className={`${fredoka.variable} ${nunito.variable}`}
      style={themeToCssVars(site.theme)}
    >
      <body>
        <EducationalOrganizationJsonLd />
        <NavProgress />
        <ServiceWorkerRegister />
        {children}
      </body>
    </html>
  )
}
