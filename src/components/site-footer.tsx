import { NAV_LINKS, SITE, whatsappHref } from '@/lib/site'
import { PaperEdge, Sun } from '@/components/illustrations'

export function SiteFooter() {
  const waHref = whatsappHref(`Halo ${SITE.name}, saya ingin bertanya tentang sekolah.`)
  const hasContact = Boolean(SITE.email || SITE.phone || waHref)
  return (
    <footer className="site-footer">
      <PaperEdge style={{ color: 'var(--mx-night)' }} />
      <Sun className="footer-sun" />
      <div className="sc-wrap">
        <div className="site-footer__grid">
          <div className="site-footer__brand">
            <span className="wordmark__name" style={{ color: 'inherit' }}>{SITE.name}</span>
            <p>
              Kelompok bermain dan taman kanak-kanak yang hangat — tempat anak
              usia 1–6 tahun bertumbuh melalui bermain, rasa ingin tahu, dan
              kasih sayang.
            </p>
            {SITE.address || SITE.hours ? (
              <p>
                {SITE.address}
                {SITE.address && SITE.hours ? <br /> : null}
                {SITE.hours}
              </p>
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
            </ul>
          </div>
          <div>
            <h3>Hubungi Kami</h3>
            {hasContact ? (
              <ul>
                {SITE.email ? (
                  <li>
                    <a href={`mailto:${SITE.email}`}>{SITE.email}</a>
                  </li>
                ) : null}
                {SITE.phone ? (
                  <li>
                    <a href={`tel:${SITE.phone.replace(/\s/g, '')}`}>{SITE.phone}</a>
                  </li>
                ) : null}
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
                Kontak langsung segera tersedia — sementara ini silakan gunakan{' '}
                <a href="#kunjung">formulir kunjungan</a>.
              </p>
            )}
          </div>
        </div>
        <div className="site-footer__legal">
          <span>© {new Date().getFullYear()} {SITE.fullName}. Seluruh hak cipta dilindungi.</span>
          <span>Dibangun dengan hangat untuk keluarga Indonesia.</span>
        </div>
      </div>
    </footer>
  )
}
