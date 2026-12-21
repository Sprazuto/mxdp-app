/* Row shapes mirror supabase/migrations/21_gallery.sql column-for-column;
   keep in sync. Audit columns (created_by/updated_by) and seed_tag are
   service-role only and intentionally absent — the migration grants only
   the column sets below to anon/authenticated. */

export const GALLERY_VISIBILITIES = ['public', 'orang_tua'] as const
export type GalleryVisibility = (typeof GALLERY_VISIBILITIES)[number]

export const GALLERY_BUCKETS = ['gallery-public', 'gallery-parents'] as const
export type GalleryBucket = (typeof GALLERY_BUCKETS)[number]

export interface GalleryAlbum {
  id: string
  title: string
  event_date: string
  description: string | null
  visibility: GalleryVisibility
  cover_photo_id: string | null
  created_at: string
}

export interface GalleryPhoto {
  id: string
  album_id: string
  bucket: GalleryBucket
  storage_path: string
  caption: string | null
  sort_order: number
  width: number | null
  height: number | null
  created_at: string
}
