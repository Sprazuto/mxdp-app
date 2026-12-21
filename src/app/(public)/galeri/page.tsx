import type { Metadata } from 'next'
import { NavLink as Link } from '@/components/nav-link'
import { Images } from 'lucide-react'
import { getSite } from '@/lib/site-server'
import {
  createSupabaseServerClient,
  isSupabaseConfigured,
} from '@/lib/supabase/client'
import { listGalleryAlbumCards } from '@/lib/gallery/data'
import { resolveGalleryPhotoUrls } from '@/lib/gallery/urls'
import './galeri.css'

/* Album covers live in the public bucket at permanent URLs, so a short ISR
   window is safe — the page refreshes within minutes of a staf publish. */
export const revalidate = 300

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite()
  return {
    title: 'Galeri Kegiatan',
    description: `Dokumentasi kegiatan anak-anak di ${site.name} — momen bermain, belajar, dan berkarya bersama.`,
  }
}

const fmtDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

export default async function GaleriPage() {
  /* Migration 21 not applied or a transient read failure degrades to the
     honest "belum ada album" state — the public page never crashes. */
  let cards: Awaited<ReturnType<typeof listGalleryAlbumCards>> = []
  if (isSupabaseConfigured()) {
    try {
      cards = await listGalleryAlbumCards(createSupabaseServerClient(), {
        publicOnly: true,
      })
    } catch (e) {
      console.error('[galeri] public album list failed:', e)
    }
  }

  const covers = await resolveGalleryPhotoUrls(
    cards.flatMap((c) => (c.cover ? [c.cover] : []))
  )
  const coverUrl = new Map(covers.map((v) => [v.photo.id, v.url]))

  return (
    <main id="konten" className="status-check">
      <div className="sc-wrap">
        <div className="gal-hero">
          <span className="sc-label">Galeri</span>
          <h1 className="sc-display sc-display--lg">Dokumentasi Kegiatan</h1>
          <p className="sc-body">
            Momen-momen berharga anak-anak saat bermain, belajar, dan berkarya
            di sekolah — dikurasi oleh tim kami.
          </p>
        </div>

        {cards.length === 0 ? (
          <div className="form-state" role="status">
            <span className="form-state__icon">
              <Images aria-hidden="true" />
            </span>
            <h3>Belum ada album</h3>
            <p>
              Dokumentasi kegiatan akan tampil di halaman ini setelah sekolah
              menerbitkan album pertama.
            </p>
          </div>
        ) : (
          <ul className="gal-albums" role="list">
            {cards.map(({ album, photoCount, cover }) => (
              <li key={album.id}>
                <Link href={`/galeri/${album.id}`} className="mx-card gal-album">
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
