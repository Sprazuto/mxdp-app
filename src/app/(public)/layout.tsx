import { SiteHeader } from '@/components/site-header'
import { SiteFooter } from '@/components/site-footer'
import { getSite } from '@/lib/site-server'

export default async function PublicLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const site = await getSite()
  return (
    <>
      <a href="#konten" className="skip-link">
        Langsung ke konten
      </a>
      <SiteHeader site={site} />
      <span data-sc-progress aria-hidden="true" />
      {children}
      <SiteFooter site={site} />
    </>
  )
}
