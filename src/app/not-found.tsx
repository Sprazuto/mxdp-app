import { NavLink as Link } from '@/components/nav-link'
import type { Metadata } from 'next'
import { Butterfly, WordmarkMark } from '@/components/illustrations'
import { getSite } from '@/lib/site-server'

export const metadata: Metadata = {
  title: 'Halaman tidak ditemukan',
}

/* Root not-found: catches every unmatched URL, which renders inside the root
   layout only — no (public) chrome — so this page carries its own minimal
   branded header with a home link instead of the full site header. */
export default async function NotFound() {
  const site = await getSite()
  return (
    <div className="status-page">
      <header className="status-page__head">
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
      </header>
      <main className="status-page__main">
        <Butterfly style={{ width: '5rem' }} />
        <h1 className="sc-display">Halaman ini sedang bermain petak umpet.</h1>
        <p>
          Alamat yang Anda tuju tidak ditemukan. Mari kembali ke halaman utama.
        </p>
        <Link href="/" className="mx-btn mx-btn--primary">
          Kembali ke Beranda
        </Link>
      </main>
    </div>
  )
}
