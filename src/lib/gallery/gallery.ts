/* Pure helpers for the galeri/dokumentasi kegiatan feature — no next/* or
   supabase imports so the module stays unit-testable under `node --test`. */
import {
  GALLERY_VISIBILITIES,
  type GalleryAlbum,
  type GalleryBucket,
  type GalleryPhoto,
  type GalleryVisibility,
} from '../../types/gallery.ts'

export const GALLERY_PUBLIC_BUCKET: GalleryBucket = 'gallery-public'
export const GALLERY_PARENTS_BUCKET: GalleryBucket = 'gallery-parents'

export const GALLERY_TITLE_MAX = 200
export const GALLERY_DESCRIPTION_MAX = 4000
export const GALLERY_CAPTION_MAX = 300

/* Storage guards mirror the migration-21 bucket file_size_limit. Uploads
   are compressed client-side far below this; the bound exists for the
   direct-storage and seed paths. */
export const GALLERY_MAX_FILE_BYTES = 2 * 1024 * 1024
export const GALLERY_ACCEPTED_MIME = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const
export type GalleryMime = (typeof GALLERY_ACCEPTED_MIME)[number]

/* Largest edge the client-side compressor emits — keeps a JPEG under a few
   hundred KB so multi-uploads stay well inside the free storage quota and
   the server-action body limit. */
export const GALLERY_MAX_DIMENSION = 1600
export const GALLERY_JPEG_QUALITY = 0.82

export const GALLERY_VISIBILITY_LABELS: Record<GalleryVisibility, string> = {
  public: 'Publik',
  orang_tua: 'Orang Tua',
}

export function isGalleryVisibility(value: string): value is GalleryVisibility {
  return (GALLERY_VISIBILITIES as readonly string[]).includes(value)
}

export function bucketForVisibility(visibility: GalleryVisibility): GalleryBucket {
  return visibility === 'public' ? GALLERY_PUBLIC_BUCKET : GALLERY_PARENTS_BUCKET
}

/* Object path convention (migration 21): <album_id>/<photo_id>.<ext>. */
export function galleryObjectPath(
  albumId: string,
  photoId: string,
  mime: GalleryMime
): string {
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg'
  return `${albumId}/${photoId}.${ext}`
}

export function isValidGalleryDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  )
}

/* The public object URL only exists for the public bucket — private-album
   photos are always served through short-lived signed URLs (service role). */
export function galleryPublicObjectUrl(
  supabaseUrl: string,
  storagePath: string
): string {
  return `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/public/${GALLERY_PUBLIC_BUCKET}/${storagePath}`
}

/* Cover resolution shared by every surface: the explicit pick wins, else
   the first photo in urutan. Returns null for empty albums. */
export function resolveCoverPhoto(
  album: Pick<GalleryAlbum, 'cover_photo_id'>,
  photos: readonly Pick<GalleryPhoto, 'id'>[]
): string | null {
  if (
    album.cover_photo_id &&
    photos.some((p) => p.id === album.cover_photo_id)
  ) {
    return album.cover_photo_id
  }
  return photos[0]?.id ?? null
}

/* Reorder a photo within its album's ordered list — returns the ids in
   their new order, or null when the move is a no-op (edge of the list). */
export function movePhotoOrder(
  orderedIds: readonly string[],
  photoId: string,
  direction: 'up' | 'down'
): string[] | null {
  const index = orderedIds.indexOf(photoId)
  if (index < 0) return null
  const target = direction === 'up' ? index - 1 : index + 1
  if (target < 0 || target >= orderedIds.length) return null
  const next = [...orderedIds]
  ;[next[index], next[target]] = [next[target], next[index]]
  return next
}

/* PostgREST "table not in schema cache" when migration 21 is not applied
   yet — surfaces degrade to an honest empty state, never a crash. */
export function isMissingGalleryTable(error: {
  code?: string
  message: string
}): boolean {
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    (/gallery_albums|gallery_photos/.test(error.message) &&
      /not find|does not exist|schema cache/i.test(error.message))
  )
}
