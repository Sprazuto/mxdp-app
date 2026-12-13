import Link from 'next/link'
import { CalendarDays } from 'lucide-react'
import { NAV_LINKS } from '@/lib/site'
import { WordmarkMark } from '@/components/illustrations'
import { MobileNav } from '@/components/mobile-nav'

export function Wordmark() {
  return (
    <Link href="/" className="wordmark" aria-label="MXDP — beranda">
      <WordmarkMark className="wordmark__mark" />
      <span className="wordmark__text">
        <span className="wordmark__name">MXDP</span>
        <span className="wordmark__sub">Kelompok Bermain & TK</span>
      </span>
    </Link>
  )
}

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="site-header__bar">
        <Wordmark />
        <nav className="site-nav" aria-label="Navigasi utama">
          {NAV_LINKS.map((link) => (
            <a key={link.href} href={link.href}>
              {link.label}
            </a>
          ))}
        </nav>
        <a href="#kunjung" className="mx-btn mx-btn--primary">
          <CalendarDays aria-hidden="true" />
          Jadwalkan Kunjungan
        </a>
        <MobileNav />
      </div>
    </header>
  )
}
