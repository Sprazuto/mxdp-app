import type { Metadata } from 'next'
import { NavLink as Link } from '@/components/nav-link'
import { Images, Lock } from 'lucide-react'
import { getSite } from '@/lib/site-server'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { requireParent } from '@/lib/parent/auth'
import { listGalleryAlbumCards } from '@/lib/gallery/data'
import { resolveGalleryPhotoUrls } from '@/lib/gallery/urls'
import { GALLERY_VISIBILITY_LABELS } from '@/lib/gallery/gallery'
import '../../galeri/galeri.css'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite()
  return {
    title: 'Galeri Kegiatan',
    description: `Dokumentasi kegiatan anak-anak di ${site.name}.`,
    robots: 'noindex, nofollow',
  }
}

const fmtDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

export default async function DasborGaleriPage() {
  await requireParent()
  const supabase = await createSupabaseAuthClient()

  let cards: Awaited<ReturnType<typeof listGalleryAlbumCards>> = []
  try {
    cards = await listGalleryAlbumCards(supabase)
  } catch (e) {
    console.error('[dasbor-galeri] album list failed:', e)
  }

  let coverUrl = new Map<string, string>()
  try {
    const covers = await resolveGalleryPhotoUrls(
      cards.flatMap((c) => (c.cover ? [c.cover] : []))
    )
    coverUrl = new Map(covers.map((v) => [v.photo.id, v.url]))
  } catch (e) {
    console.error('[dasbor-galeri] cover signing failed:', e)
  }

  return (
    <main id="konten" className="status-check">
      <div className="sc-wrap">
        <div className="gal-hero">
          <span className="sc-label">Dasbor Orang Tua</span>
          <h1 className="sc-display sc-display--lg">Galeri Kegiatan</h1>
          <p className="sc-body">
            Dokumentasi kegiatan anak-anak di sekolah. Album bertanda{' '}
            <Lock aria-hidden="true" style={{ width: '0.9em', height: '0.9em' }} />{' '}
            khusus orang tua dan tidak tampil di situs publik.
          </p>
          <p>
            <Link href="/dasbor" className="mx-link">
              Kembali ke dasbor
            </Link>
          </p>
        </div>

        {cards.length === 0 ? (
          <div className="form-state" role="status">
            <span className="form-state__icon">
              <Images aria-hidden="true" />
            </span>
            <h3>Belum ada album</h3>
            <p>
              Dokumentasi kegiatan akan tampil di sini setelah sekolah
              menerbitkan album pertama.
            </p>
          </div>
        ) : (
          <ul className="gal-albums" role="list">
            {cards.map(({ album, photoCount, cover }) => (
              <li key={album.id}>
                <Link
                  href={`/dasbor/galeri/${album.id}`}
                  className="mx-card gal-album"
                >
                  {cover && coverUrl.get(cover.id) ? (
                    // eslint-disable-next-line @next/next/no-img-element -- signed Supabase cover; sized by .gal-album__cover
                    <img
                      src={coverUrl.get(cover.id)}
                      alt=""
                      className="gal-album__cover"
                      loading="lazy"
                    />
                  ) : (
                    <span className="gal-album__cover gal-album__cover--empty">
                      Belum ada foto
                    </span>
                  )}
                  <span className="gal-album__body">
                    <span className="gal-album__meta">
                      <span>{fmtDate(album.event_date)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{photoCount} foto</span>
                      {album.visibility !== 'public' && (
                        <span className="mx-chip mx-chip--lav">
                          <Lock aria-hidden="true" />
                          {GALLERY_VISIBILITY_LABELS[album.visibility]}
                        </span>
                      )}
                    </span>
                    <h3>{album.title}</h3>
                    {album.description && (
                      <p className="gal-album__desc">{album.description}</p>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  )
}
