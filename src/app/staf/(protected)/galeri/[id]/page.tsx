import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { NavLink as Link } from '@/components/nav-link'
import { ArrowLeft } from 'lucide-react'
import { requireStaff } from '@/lib/staff/auth'
import { staffDataClient } from '@/lib/staff/data'
import {
  getGalleryAlbum,
  listGalleryPhotos,
} from '@/lib/gallery/data'
import { resolveGalleryPhotoUrls } from '@/lib/gallery/urls'
import { isUuid } from '@/lib/admin/access'
import { GalleryAlbumEditor } from '@/components/staff/GalleryAlbumForms'
import { GalleryPhotoManager } from '@/components/staff/GalleryPhotoManager'
import '../../../../(public)/galeri/galeri.css'

export const metadata: Metadata = { title: 'Album — Portal Staf' }

export default async function StaffGalleryAlbumPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const identity = await requireStaff()
  const { id } = await params
  if (!isUuid(id)) notFound()

  const client = await staffDataClient(identity)
  const album = await getGalleryAlbum(client, id)
  if (!album) notFound()

  const photos = await listGalleryPhotos(client, album.id)
  const views = await resolveGalleryPhotoUrls(photos)

  return (
    <div className="adm-list">
      <div className="adm-list__head">
        <h1>{album.title}</h1>
        <p>
          <Link href="/staf/galeri" className="mx-link">
            <ArrowLeft aria-hidden="true" /> Semua album
          </Link>
        </p>
      </div>

      <GalleryAlbumEditor album={album} />
      <GalleryPhotoManager
        albumId={album.id}
        coverPhotoId={album.cover_photo_id}
        photos={views}
      />
    </div>
  )
}
