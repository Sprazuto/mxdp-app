import { NavLink as Link } from '@/components/nav-link'
import { ArrowUpRight } from 'lucide-react'
import { NAV_LINKS, phoneEntries, whatsappHref } from '@/lib/site'
import type { SiteInfo, SiteSocial } from '@/lib/site'
import { PaperEdge, Sun } from '@/components/illustrations'

const SOCIAL_LABELS: Record<keyof SiteSocial, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  youtube: 'YouTube',
  tiktok: 'TikTok',
}

export function SiteFooter({
  site,
  hasLegalDocs = false,
}: {
  site: SiteInfo
  /* Shows the /legalitas link only after the owner publishes at least one
     legalDocument — white-label sites without documents get no dead link. */
  hasLegalDocs?: boolean
}) {
  const waHref = whatsappHref(site, `Halo ${site.name}, saya ingin bertanya tentang sekolah.`)
  const hasContact = Boolean(site.email || site.phone || waHref)
  const socialEntries = (Object.keys(SOCIAL_LABELS) as (keyof SiteSocial)[])
    .map((key) => ({ key, label: SOCIAL_LABELS[key], url: site.social[key] }))
    .filter((entry) => entry.url)
  return (
    <footer className="site-footer">
      <PaperEdge style={{ color: 'var(--mx-night)' }} />
      <Sun className="footer-sun" />
      <div className="sc-wrap">
        <div className="site-footer__grid">
          <div className="site-footer__brand">
            {site.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- arbitrary CMS-hosted mark; sized by .wordmark__mark
              <img src={site.logoUrl} alt="" className="wordmark__mark" />
            ) : null}
            <span className="wordmark__name" style={{ color: 'inherit' }}>{site.name}</span>
            <p>{site.description}</p>
            {site.address || site.hours ? (
              <p>
                {site.address}
                {site.address && site.hours ? <br /> : null}
                {site.hours}
              </p>
            ) : null}
            {site.mapsUrl ? (
              <p>
                <a href={site.mapsUrl} target="_blank" rel="noopener noreferrer">
                  <ArrowUpRight aria-hidden="true" />
                  Lihat di Google Maps
                </a>
              </p>
            ) : null}
            {socialEntries.length ? (
              <ul className="site-footer__social">
                {socialEntries.map((entry) => (
                  <li key={entry.key}>
                    <a href={entry.url} target="_blank" rel="noopener noreferrer">
                      <ArrowUpRight aria-hidden="true" />
                      {entry.label}
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <div>
            <h3>Jelajahi</h3>
            <ul>
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <a href={link.href}>{link.label}</a>
                </li>
              ))}
              <li>
                <a href="#kunjung">Jadwalkan Kunjungan</a>
              </li>
              {hasLegalDocs ? (
                <li>
                  <Link href="/legalitas">Legalitas</Link>
                </li>
              ) : null}
              <li>
                <Link href="/pendaftaran/status">Cek Status Pendaftaran</Link>
              </li>
              <li>
                <Link href="/pendaftaran/masuk">Masuk</Link>
              </li>
              <li>
                <Link href="/staf">Portal Staf</Link>
              </li>
            </ul>
          </div>
          <div>
            <h3>Hubungi Kami</h3>
            {hasContact ? (
              <ul>
                {site.email ? (
                  <li>
                    <a href={`mailto:${site.email}`}>{site.email}</a>
                  </li>
                ) : null}
                {site.phone
                  ? phoneEntries(site.phone).map((entry) => (
                      <li key={entry.label}>
                        {entry.tel ? (
                          <a href={`tel:${entry.tel}`}>{entry.label}</a>
                        ) : (
                          entry.label
                        )}
                      </li>
                    ))
                  : null}
                {waHref ? (
                  <li>
                    <a href={waHref} target="_blank" rel="noopener noreferrer">
                      WhatsApp Kami
                    </a>
                  </li>
                ) : null}
              </ul>
            ) : (
              <p>
                Sapa kami lewat{' '}
                <a href="#kunjung">formulir kunjungan</a> — kami segera
                menghubungi Anda.
              </p>
            )}
          </div>
        </div>
        <div className="site-footer__legal">
          <span>© {new Date().getFullYear()} {site.fullName}. Seluruh hak cipta dilindungi.</span>
          <span>Dibangun dengan hangat untuk keluarga Indonesia.</span>
        </div>
      </div>
    </footer>
  )
}
