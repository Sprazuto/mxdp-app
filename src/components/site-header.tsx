import { NavLink as Link } from '@/components/nav-link'
import { CalendarDays } from 'lucide-react'
import { NAV_LINKS } from '@/lib/site'
import type { SiteInfo } from '@/lib/site'
import { WordmarkMark } from '@/components/illustrations'
import { MobileNav } from '@/components/mobile-nav'
import { ParentAuthLink } from '@/components/parent-auth-link'

export function Wordmark({ site }: { site: SiteInfo }) {
  return (
    <Link href="/" className="wordmark" aria-label={`${site.name} Kelompok Bermain & TK — beranda`}>
      {site.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- arbitrary CMS-hosted mark; sized by .wordmark__mark
        <img src={site.logoUrl} alt="" className="wordmark__mark" />
      ) : (
        <WordmarkMark className="wordmark__mark" />
      )}
      <span className="wordmark__text">
        <span className="wordmark__name">{site.name}</span>{' '}
        <span className="wordmark__sub">Kelompok Bermain & TK</span>
      </span>
    </Link>
  )
}

export function SiteHeader({ site }: { site: SiteInfo }) {
  return (
    <header className="site-header">
      <div className="site-header__bar">
        <Wordmark site={site} />
        <nav className="site-nav" aria-label="Navigasi utama">
          {NAV_LINKS.map((link) => (
            <a key={link.href} href={link.href}>
              {link.label}
            </a>
          ))}
        </nav>
        <div className="site-header__ctas">
          <ParentAuthLink className="mx-btn mx-btn--ghost" />
          <a href="#kunjung" className="mx-btn mx-btn--primary">
            <CalendarDays aria-hidden="true" />
            Jadwalkan Kunjungan
          </a>
        </div>
        <MobileNav site={site} />
      </div>
    </header>
  )
}
