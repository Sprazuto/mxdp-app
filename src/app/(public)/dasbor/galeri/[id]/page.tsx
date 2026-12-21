import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { NavLink as Link } from '@/components/nav-link'
import { ArrowLeft, Lock } from 'lucide-react'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { requireParent } from '@/lib/parent/auth'
import { getGalleryAlbum, listGalleryPhotos } from '@/lib/gallery/data'
import { resolveGalleryPhotoUrls } from '@/lib/gallery/urls'
import { GALLERY_VISIBILITY_LABELS } from '@/lib/gallery/gallery'
import { isUuid } from '@/lib/admin/access'
import { GalleryLightbox } from '@/components/gallery/GalleryLightbox'
import '../../../galeri/galeri.css'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Galeri Kegiatan',
  robots: 'noindex, nofollow',
}

const fmtDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

export default async function DasborGaleriAlbumPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await requireParent()
  const { id } = await params
  if (!isUuid(id)) notFound()

  const supabase = await createSupabaseAuthClient()
  /* The parent session reads as `authenticated` — migration-21 RLS resolves
     every album (public + orang tua). */
  const album = await getGalleryAlbum(supabase, id)
  if (!album) notFound()

  const photos = await listGalleryPhotos(supabase, album.id)
  const views = await resolveGalleryPhotoUrls(photos)

  return (
    <main id="konten" className="status-check">
      <div className="sc-wrap">
        <div className="gal-hero">
          <Link href="/dasbor/galeri" className="mx-link">
            <ArrowLeft aria-hidden="true" /> Semua album
          </Link>
          <h1 className="sc-display sc-display--lg">{album.title}</h1>
          <p className="sc-body">
            <span className="mx-chip mx-chip--sky">{fmtDate(album.event_date)}</span>{' '}
            {album.visibility !== 'public' && (
              <span className="mx-chip mx-chip--lav">
                <Lock aria-hidden="true" />
                {GALLERY_VISIBILITY_LABELS[album.visibility]}
              </span>
            )}{' '}
            {photos.length} foto
          </p>
          {album.description && <p className="sc-body">{album.description}</p>}
        </div>

        {views.length === 0 ? (
          <p className="form-note">Album ini belum memiliki foto.</p>
        ) : (
          <GalleryLightbox
            photos={views.map(({ photo, url }) => ({
              id: photo.id,
              url,
              caption: photo.caption,
              alt: photo.caption ?? `Foto kegiatan ${album.title}`,
            }))}
          />
        )}
      </div>
    </main>
  )
}
