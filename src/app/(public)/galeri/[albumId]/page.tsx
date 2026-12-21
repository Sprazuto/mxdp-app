import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { NavLink as Link } from '@/components/nav-link'
import { ArrowLeft } from 'lucide-react'
import {
  createSupabaseServerClient,
  isSupabaseConfigured,
} from '@/lib/supabase/client'
import { getGalleryAlbum, listGalleryPhotos } from '@/lib/gallery/data'
import { resolveGalleryPhotoUrls } from '@/lib/gallery/urls'
import { isUuid } from '@/lib/admin/access'
import { GalleryLightbox } from '@/components/gallery/GalleryLightbox'
import '../galeri.css'

export const revalidate = 300

export async function generateMetadata({
  params,
}: {
  params: Promise<{ albumId: string }>
}): Promise<Metadata> {
  const { albumId } = await params
  if (!isSupabaseConfigured() || !isUuid(albumId)) return { title: 'Galeri' }
  const album = await getGalleryAlbum(createSupabaseServerClient(), albumId)
  return { title: album ? `${album.title} — Galeri` : 'Galeri' }
}

const fmtDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

export default async function GaleriAlbumPage({
  params,
}: {
  params: Promise<{ albumId: string }>
}) {
  const { albumId } = await params
  /* The cookieless anon client resolves only public albums under RLS —
     private-album ids legitimately 404 here. */
  const album =
    isSupabaseConfigured() && isUuid(albumId)
      ? await getGalleryAlbum(createSupabaseServerClient(), albumId)
      : null
  if (!album || album.visibility !== 'public') notFound()

  const photos = await listGalleryPhotos(createSupabaseServerClient(), album.id)
  const views = await resolveGalleryPhotoUrls(photos)

  return (
    <main id="konten" className="status-check">
      <div className="sc-wrap">
        <div className="gal-hero">
          <Link href="/galeri" className="mx-link">
            <ArrowLeft aria-hidden="true" /> Semua album
          </Link>
          <h1 className="sc-display sc-display--lg">{album.title}</h1>
          <p className="sc-body">
            <span className="mx-chip mx-chip--sky">{fmtDate(album.event_date)}</span>{' '}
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
