import type { Metadata } from 'next'
import { ArrowLeft, Download, FileText, ScrollText } from 'lucide-react'
import { NavLink as Link } from '@/components/nav-link'
import { getLegalDocuments } from '@/lib/sanity'
import { formatLegalDate, resolveLegalDocuments } from '@/lib/legal'
import type { LegalDocumentItem } from '@/types'
import { getSite } from '@/lib/site-server'

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite()
  return {
    title: 'Legalitas & Dokumen Resmi',
    description:
      `Dokumen resmi ${site.name} — SK pendirian, akreditasi, NPSN, dan ` +
      'yayasan penyelenggara, dalam bentuk berkas asli atau ringkasan data registry.',
  }
}

function LegalCard({ doc }: { doc: LegalDocumentItem }) {
  const date = formatLegalDate(doc.issuedDate)
  return (
    <article className="legal-card">
      <div className="legal-card__head">
        <span className="legal-card__icon">
          <ScrollText aria-hidden="true" />
        </span>
        <span
          className={`mx-chip ${doc.fileUrl ? 'mx-chip--mint' : 'mx-chip--sky'}`}
        >
          {doc.fileUrl ? 'Dokumen asli' : 'Data registry'}
        </span>
      </div>
      <h2>{doc.title}</h2>
      {doc.summary ? <p className="legal-card__summary">{doc.summary}</p> : null}
      {doc.documentNumber || doc.issuer || date ? (
        <dl className="legal-card__facts">
          {doc.documentNumber ? (
            <div>
              <dt>Nomor</dt>
              <dd className="legal-card__no">{doc.documentNumber}</dd>
            </div>
          ) : null}
          {doc.issuer ? (
            <div>
              <dt>Penerbit</dt>
              <dd>{doc.issuer}</dd>
            </div>
          ) : null}
          {date ? (
            <div>
              <dt>Tanggal</dt>
              <dd>{date}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      <div className="legal-card__foot">
        {doc.fileUrl ? (
          <a
            href={doc.fileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mx-btn mx-btn--primary"
          >
            <Download aria-hidden="true" />
            Unduh dokumen
          </a>
        ) : (
          <a
            href={`/legalitas/ringkasan/${doc.id}`}
            className="mx-btn mx-btn--ghost"
          >
            <Download aria-hidden="true" />
            Unduh ringkasan (PDF)
          </a>
        )}
      </div>
    </article>
  )
}

export default async function LegalitasPage() {
  const [site, rawDocs] = await Promise.all([
    getSite(),
    getLegalDocuments().catch(() => []),
  ])
  const docs = resolveLegalDocuments(rawDocs)
  const hasRegistryOnly = docs.some((d) => !d.fileUrl)

  return (
    <main id="konten" className="legalitas">
      <div className="sc-wrap">
        <div className="status-check__lead">
          <span className="sc-label">Legalitas</span>
          <h1 className="sc-display sc-display--lg">
            Legalitas &amp; Dokumen Resmi
          </h1>
          <p className="sc-body">
            Dokumen pendirian dan perizinan {site.name} yang dapat diunduh
            langsung — berkas asli dari pengelola, atau ringkasan data
            registry resmi selagi berkas asli disiapkan.
          </p>
        </div>

        {docs.length ? (
          <>
            <div className="legal-grid">
              {docs.map((doc) => (
                <LegalCard key={doc.id} doc={doc} />
              ))}
            </div>
            {hasRegistryOnly ? (
              <p className="legal-note">
                <FileText aria-hidden="true" />
                Kartu bertanda “Data registry” menawarkan ringkasan PDF yang
                dibuat otomatis dari data resmi — bukan pindai dokumen asli.
                Berkas asli menggantikannya setelah diunggah pengelola.
              </p>
            ) : null}
          </>
        ) : (
          <div className="mx-card legal-empty">
            <h2>Belum ada dokumen yang diterbitkan</h2>
            <p>
              Dokumen legalitas {site.name} akan tampil di halaman ini setelah
              diterbitkan pengelola. Sementara itu, ringkasan data registry
              sekolah dapat dilihat pada bagian Profil di beranda.
            </p>
            <Link href="/#profil" className="mx-btn mx-btn--ghost">
              <ArrowLeft aria-hidden="true" />
              Lihat profil sekolah
            </Link>
          </div>
        )}
      </div>
    </main>
  )
}
