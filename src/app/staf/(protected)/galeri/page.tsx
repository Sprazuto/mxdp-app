import type { Metadata } from 'next'
import { NavLink as Link } from '@/components/nav-link'
import { requireStaff } from '@/lib/staff/auth'
import { staffDataClient, StaffDataError } from '@/lib/staff/data'
import { listGalleryAlbumCards } from '@/lib/gallery/data'
import { resolveGalleryPhotoUrls } from '@/lib/gallery/urls'
import { GALLERY_VISIBILITY_LABELS } from '@/lib/gallery/gallery'
import { GalleryAlbumCreate } from '@/components/staff/GalleryAlbumForms'
import '../../../(public)/galeri/galeri.css'

export const metadata: Metadata = { title: 'Galeri — Portal Staf' }

const fmtDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

export default async function StaffGalleryPage() {
  const identity = await requireStaff()
  const client = await staffDataClient(identity)

  /* Migration 21 might not be applied yet — degrade to an honest empty
     state instead of crashing. */
  let cards: Awaited<ReturnType<typeof listGalleryAlbumCards>> = []
  try {
    cards = await listGalleryAlbumCards(client)
  } catch (e) {
    if (!(e instanceof StaffDataError)) {
      console.error('[staf-galeri] album list failed:', e)
    }
  }

  let coverUrl = new Map<string, string>()
  try {
    const covers = await resolveGalleryPhotoUrls(
      cards.flatMap((c) => (c.cover ? [c.cover] : []))
    )
    coverUrl = new Map(covers.map((v) => [v.photo.id, v.url]))
  } catch (e) {
    console.error('[staf-galeri] cover signing failed:', e)
  }

  return (
    <div className="adm-list">
      <div className="adm-list__head">
        <h1>Galeri Kegiatan</h1>
        <p>
          Album dokumentasi kegiatan — publik tampil di /galeri, orang tua
          hanya di portal orang tua.
        </p>
      </div>

      <GalleryAlbumCreate />

      <section className="mx-card adm-docs" aria-labelledby="gal-list">
        <h2 id="gal-list">Semua album</h2>
        {cards.length === 0 ? (
          <p className="adm-docs__empty">Belum ada album sama sekali.</p>
        ) : (
          <ul className="gal-albums" role="list">
            {cards.map(({ album, photoCount, cover }) => (
              <li key={album.id}>
                <Link
                  href={`/staf/galeri/${album.id}`}
                  className="mx-card gal-album"
                >
                  {cover && coverUrl.get(cover.id) ? (
                    // eslint-disable-next-line @next/next/no-img-element -- Supabase-hosted cover; sized by .gal-album__cover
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
                      <span
                        className={`mx-chip ${album.visibility === 'public' ? 'mx-chip--mint' : 'mx-chip--lav'}`}
                      >
                        {GALLERY_VISIBILITY_LABELS[album.visibility]}
                      </span>
                    </span>
                    <h3>{album.title}</h3>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
