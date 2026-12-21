/* Server-only module — it imports the service-role client, which must
   never reach a Client Component (it needs SUPABASE_SERVICE_ROLE_KEY). */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { GalleryPhoto } from '@/types/gallery'
import { createServiceRoleClient } from '@/lib/supabase/service'
import {
  GALLERY_PARENTS_BUCKET,
  GALLERY_PUBLIC_BUCKET,
  galleryPublicObjectUrl,
} from './gallery.ts'

export interface GalleryPhotoView {
  photo: GalleryPhoto
  /* Permanent public object URL for gallery-public rows; a short-lived
     signed URL for gallery-parents rows. */
  url: string
}

/* Signed-URL lifetime for private-album photos. Parent and staf pages are
   force-dynamic so every render mints fresh URLs; an hour covers any
   realistic dwell time without leaving links warm overnight. */
const SIGNED_URL_TTL_SECONDS = 3600

/* Resolves displayable URLs for a photo list in one round-trip per bucket.
   Public-bucket rows get the permanent CDN URL; parents-bucket rows go
   through the service role's createSignedUrls — the only reader the
   private bucket allows (no storage.objects policies, migration 21). */
export async function resolveGalleryPhotoUrls(
  photos: readonly GalleryPhoto[],
  { serviceClient }: { serviceClient?: SupabaseClient } = {}
): Promise<GalleryPhotoView[]> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '') ?? ''
  const publicViews = new Map<string, string>()
  const privatePaths: string[] = []
  const privateIndex = new Map<string, GalleryPhoto[]>()

  for (const photo of photos) {
    if (photo.bucket === GALLERY_PUBLIC_BUCKET) {
      publicViews.set(photo.id, galleryPublicObjectUrl(supabaseUrl, photo.storage_path))
    } else {
      privatePaths.push(photo.storage_path)
      const list = privateIndex.get(photo.storage_path) ?? []
      list.push(photo)
      privateIndex.set(photo.storage_path, list)
    }
  }

  const urls = new Map<string, string>(publicViews)
  if (privatePaths.length > 0) {
    const client = serviceClient ?? createServiceRoleClient()
    const { data, error } = await client.storage
      .from(GALLERY_PARENTS_BUCKET)
      .createSignedUrls(privatePaths, SIGNED_URL_TTL_SECONDS)
    if (error) throw new Error(error.message)
    for (const item of data ?? []) {
      const path = (item as { path?: string }).path
      const signed = (item as { signedUrl?: string }).signedUrl
      if (!path || !signed) continue
      /* storage-js has returned both absolute URLs and /object/sign/…
         paths across versions — accept either. */
      const url = /^https?:\/\//.test(signed)
        ? signed
        : `${supabaseUrl}/storage/v1${signed}`
      for (const photo of privateIndex.get(path) ?? []) {
        urls.set(photo.id, url)
      }
    }
  }

  return photos.map((photo) => ({ photo, url: urls.get(photo.id) ?? '' }))
}
