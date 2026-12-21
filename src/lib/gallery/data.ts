import type { SupabaseClient } from '@supabase/supabase-js'
import type { GalleryAlbum, GalleryPhoto } from '@/types/gallery'
import { isMissingGalleryTable, resolveCoverPhoto } from './gallery.ts'

export class GalleryDataError extends Error {}

/* The exact column sets migration 21 grants to anon/authenticated —
   selecting seed_tag or the audit columns would error at PostgREST. */
const ALBUM_COLUMNS =
  'id, title, event_date, description, visibility, cover_photo_id, created_at'
const PHOTO_COLUMNS =
  'id, album_id, bucket, storage_path, caption, sort_order, width, height, created_at'

const MAX_ALBUMS = 200
const MAX_PHOTOS_PER_ALBUM = 500

type QueryClient = Pick<SupabaseClient, 'from'>

export interface GalleryAlbumCard {
  album: GalleryAlbum
  photoCount: number
  cover: GalleryPhoto | null
}

/* Which rows resolve depends on the caller's client: the cookieless anon
   server client sees only public albums (migration-21 RLS); a parent's
   cookie-aware client sees all. `publicOnly` adds the visibility filter on
   top — belt and braces for the public page, a no-op under anon RLS. */
export async function listGalleryAlbums(
  client: QueryClient,
  { publicOnly = false }: { publicOnly?: boolean } = {}
): Promise<GalleryAlbum[]> {
  let query = client
    .from('gallery_albums')
    .select(ALBUM_COLUMNS)
    .order('event_date', { ascending: false })
    .limit(MAX_ALBUMS)
  if (publicOnly) query = query.eq('visibility', 'public')
  const { data, error } = await query
  if (error) {
    if (isMissingGalleryTable(error)) return []
    throw new GalleryDataError(error.message)
  }
  return (data ?? []) as GalleryAlbum[]
}

export async function getGalleryAlbum(
  client: QueryClient,
  id: string
): Promise<GalleryAlbum | null> {
  const { data, error } = await client
    .from('gallery_albums')
    .select(ALBUM_COLUMNS)
    .eq('id', id)
    .maybeSingle()
  if (error) {
    if (isMissingGalleryTable(error)) return null
    throw new GalleryDataError(error.message)
  }
  return (data as GalleryAlbum | null) ?? null
}

export async function listGalleryPhotos(
  client: QueryClient,
  albumId: string
): Promise<GalleryPhoto[]> {
  const { data, error } = await client
    .from('gallery_photos')
    .select(PHOTO_COLUMNS)
    .eq('album_id', albumId)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true })
    .limit(MAX_PHOTOS_PER_ALBUM)
  if (error) {
    if (isMissingGalleryTable(error)) return []
    throw new GalleryDataError(error.message)
  }
  return (data ?? []) as GalleryPhoto[]
}

/* One query covering every listed album — card grids need covers + counts
   without an N+1. */
export async function listPhotosForAlbums(
  client: QueryClient,
  albumIds: readonly string[]
): Promise<Map<string, GalleryPhoto[]>> {
  const grouped = new Map<string, GalleryPhoto[]>()
  if (albumIds.length === 0) return grouped
  const { data, error } = await client
    .from('gallery_photos')
    .select(PHOTO_COLUMNS)
    .in('album_id', [...albumIds])
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true })
    .limit(MAX_PHOTOS_PER_ALBUM * albumIds.length)
  if (error) {
    if (isMissingGalleryTable(error)) return grouped
    throw new GalleryDataError(error.message)
  }
  for (const row of (data ?? []) as GalleryPhoto[]) {
    const list = grouped.get(row.album_id) ?? []
    list.push(row)
    grouped.set(row.album_id, list)
  }
  return grouped
}

export async function listGalleryAlbumCards(
  client: QueryClient,
  options: { publicOnly?: boolean } = {}
): Promise<GalleryAlbumCard[]> {
  const albums = await listGalleryAlbums(client, options)
  const byAlbum = await listPhotosForAlbums(
    client,
    albums.map((a) => a.id)
  )
  return albums.map((album) => {
    const photos = byAlbum.get(album.id) ?? []
    const coverId = resolveCoverPhoto(album, photos)
    return {
      album,
      photoCount: photos.length,
      cover: photos.find((p) => p.id === coverId) ?? null,
    }
  })
}

