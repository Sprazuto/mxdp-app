import { SiteHeader } from '@/components/site-header'
import { SiteFooter } from '@/components/site-footer'
import { getLegalDocuments } from '@/lib/sanity'
import { getSite } from '@/lib/site-server'

export default async function PublicLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [site, legalDocs] = await Promise.all([
    getSite(),
    getLegalDocuments().catch(() => []),
  ])
  return (
    <>
      <a href="#konten" className="skip-link">
        Langsung ke konten
      </a>
      <SiteHeader site={site} />
      <span data-sc-progress aria-hidden="true" />
      {children}
      <SiteFooter site={site} hasLegalDocs={legalDocs.length > 0} />
    </>
  )
}
