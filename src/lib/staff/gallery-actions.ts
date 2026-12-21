'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { isUuid } from '@/lib/admin/access'
import type { StaffIdentity } from './auth'
import { requireStaff } from './auth'
import { staffDataClient } from './data'
import type { StaffActionState } from './actions'
import {
  bucketForVisibility,
  galleryObjectPath,
  GALLERY_ACCEPTED_MIME,
  GALLERY_CAPTION_MAX,
  GALLERY_DESCRIPTION_MAX,
  GALLERY_MAX_FILE_BYTES,
  GALLERY_TITLE_MAX,
  isGalleryVisibility,
  isValidGalleryDate,
  movePhotoOrder,
} from '@/lib/gallery/gallery'
import type { GalleryAlbum, GalleryPhoto } from '@/types/gallery'
import type { SupabaseClient } from '@supabase/supabase-js'

const idle: StaffActionState = { ok: false, error: null, message: null }

/* Every active staff role manages the gallery — the migration-21 policies
   gate writes on current_staff_role() IS NOT NULL, identical to what
   requireStaff() proves at the app boundary. The admin-fallback session
   (env allowlist, no staff row) writes through the service role — the same
   trust level the /admin area already grants it. */
function writeClient(identity: StaffIdentity) {
  if (identity.staff) return createSupabaseAuthClient()
  return Promise.resolve(createServiceRoleClient())
}

function auditFields(identity: StaffIdentity) {
  return { created_by: identity.user.id, updated_by: identity.user.id }
}

function refresh(albumId?: string) {
  revalidatePath('/staf/galeri')
  if (albumId) revalidatePath(`/staf/galeri/${albumId}`)
  revalidatePath('/galeri')
  revalidatePath('/dasbor/galeri')
}

type ParsedAlbumFields =
  | { error: string }
  | {
      fields: {
        title: string
        event_date: string
        description: string | null
        visibility: 'public' | 'orang_tua'
      }
    }

function parseAlbumFields(formData: FormData): ParsedAlbumFields {
  const title = String(formData.get('title') ?? '').trim()
  const eventDate = String(formData.get('event_date') ?? '').trim()
  const descriptionRaw = String(formData.get('description') ?? '').trim()
  const visibilityRaw = String(formData.get('visibility') ?? '').trim()
  if (title.length === 0 || title.length > GALLERY_TITLE_MAX) {
    return { error: `Judul wajib diisi (maks. ${GALLERY_TITLE_MAX} karakter).` }
  }
  if (!isValidGalleryDate(eventDate)) {
    return { error: 'Tanggal kegiatan tidak valid.' }
  }
  if (descriptionRaw.length > GALLERY_DESCRIPTION_MAX) {
    return { error: `Deskripsi maksimal ${GALLERY_DESCRIPTION_MAX} karakter.` }
  }
  if (!isGalleryVisibility(visibilityRaw)) {
    return { error: 'Visibilitas tidak valid.' }
  }
  return {
    fields: {
      title,
      event_date: eventDate,
      description: descriptionRaw || null,
      visibility: visibilityRaw,
    },
  }
}

async function readAlbum(
  client: Pick<SupabaseClient, 'from'>,
  albumId: string
): Promise<GalleryAlbum | null> {
  const { data } = await client
    .from('gallery_albums')
    .select('id, title, event_date, description, visibility, cover_photo_id, created_at')
    .eq('id', albumId)
    .maybeSingle()
  return (data as GalleryAlbum | null) ?? null
}

async function readAlbumPhotos(
  client: Pick<SupabaseClient, 'from'>,
  albumId: string
): Promise<GalleryPhoto[]> {
  const { data } = await client
    .from('gallery_photos')
    .select('id, album_id, bucket, storage_path, caption, sort_order, width, height, created_at')
    .eq('album_id', albumId)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true })
  return (data ?? []) as GalleryPhoto[]
}

/* A visibility flip means the bytes change buckets — the private bucket is
   never public-readable, so objects are copied across service-side and the
   rows repointed before the originals are removed. */
async function moveAlbumObjects(
  service: SupabaseClient,
  photos: readonly GalleryPhoto[],
  from: string,
  to: string
): Promise<{ ok: boolean }> {
  for (const photo of photos) {
    const download = await service.storage.from(from).download(photo.storage_path)
    if (download.error || !download.data) return { ok: false }
    const mime = photo.storage_path.endsWith('.png')
      ? 'image/png'
      : photo.storage_path.endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg'
    const upload = await service.storage
      .from(to)
      .upload(photo.storage_path, download.data, { contentType: mime, upsert: true })
    if (upload.error) return { ok: false }
  }
  return { ok: true }
}

export async function createGalleryAlbumAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  const identity = await requireStaff()
  if (!isSupabaseConfigured()) return { ...idle, error: 'Layanan belum dikonfigurasi.' }
  const parsed = parseAlbumFields(formData)
  if ('error' in parsed) return { ...idle, error: parsed.error }
  const supabase = await writeClient(identity)
  const { data, error } = await supabase
    .from('gallery_albums')
    .insert({ ...parsed.fields, ...auditFields(identity) })
    .select('id')
    .single()
  if (error || !data) return { ...idle, error: 'Gagal membuat album.' }
  refresh()
  redirect(`/staf/galeri/${(data as { id: string }).id}`)
}

export async function updateGalleryAlbumAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  const identity = await requireStaff()
  if (!isSupabaseConfigured()) return { ...idle, error: 'Layanan belum dikonfigurasi.' }
  const id = String(formData.get('id') ?? '').trim()
  if (!isUuid(id)) return { ...idle, error: 'Album tidak valid.' }
  const parsed = parseAlbumFields(formData)
  if ('error' in parsed) return { ...idle, error: parsed.error }

  const reader = await staffDataClient(identity)
  const current = await readAlbum(reader, id)
  if (!current) return { ...idle, error: 'Album tidak ditemukan.' }
  const supabase = await writeClient(identity)

  if (parsed.fields.visibility !== current.visibility) {
    const photos = await readAlbumPhotos(reader, id)
    if (photos.length > 0) {
      const service = createServiceRoleClient()
      const from = bucketForVisibility(current.visibility)
      const to = bucketForVisibility(parsed.fields.visibility)
      const moved = await moveAlbumObjects(service, photos, from, to)
      if (!moved.ok) {
        return { ...idle, error: 'Gagal memindahkan berkas foto ke bucket baru.' }
      }
      /* `bucket` is deliberately outside the migration-21 UPDATE column
         grant — only the service role may repoint storage locations. */
      const { error: bucketError } = await service
        .from('gallery_photos')
        .update({ bucket: to })
        .eq('album_id', id)
      if (bucketError) {
        return { ...idle, error: 'Gagal memperbarui lokasi foto.' }
      }
      const { error: removeError } = await service.storage
        .from(from)
        .remove(photos.map((p) => p.storage_path))
      if (removeError) {
        console.error('[galeri] stale objects left in', from, removeError.message)
      }
    }
  }

  const { error } = await supabase
    .from('gallery_albums')
    .update({
      ...parsed.fields,
      updated_at: new Date().toISOString(),
      updated_by: identity.user.id,
    })
    .eq('id', id)
  if (error) return { ...idle, error: 'Gagal menyimpan perubahan album.' }
  refresh(id)
  return { ok: true, error: null, message: 'Album diperbarui.' }
}

export async function deleteGalleryAlbumAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  const identity = await requireStaff()
  if (!isSupabaseConfigured()) return { ...idle, error: 'Layanan belum dikonfigurasi.' }
  const id = String(formData.get('id') ?? '').trim()
  if (!isUuid(id)) return { ...idle, error: 'Album tidak valid.' }

  /* Objects outlive the row delete (no storage FK) — remove them first so a
     failed row delete never orphans files in a bucket nobody can reach. */
  const service = createServiceRoleClient()
  const photos = await readAlbumPhotos(service, id)
  const byBucket = new Map<string, string[]>()
  for (const photo of photos) {
    const list = byBucket.get(photo.bucket) ?? []
    list.push(photo.storage_path)
    byBucket.set(photo.bucket, list)
  }
  for (const [bucket, paths] of byBucket) {
    const { error } = await service.storage.from(bucket).remove(paths)
    if (error) console.error('[galeri] object cleanup failed:', error.message)
  }

  const supabase = await writeClient(identity)
  const { error } = await supabase.from('gallery_albums').delete().eq('id', id)
  if (error) return { ...idle, error: 'Gagal menghapus album.' }
  refresh()
  redirect('/staf/galeri')
}

export async function uploadGalleryPhotoAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  const identity = await requireStaff()
  if (!isSupabaseConfigured()) return { ...idle, error: 'Layanan belum dikonfigurasi.' }
  const albumId = String(formData.get('album_id') ?? '').trim()
  if (!isUuid(albumId)) return { ...idle, error: 'Album tidak valid.' }
  const file = formData.get('file')
  if (!(file instanceof File) || file.size === 0) {
    return { ...idle, error: 'Berkas foto wajib dipilih.' }
  }
  const mime = file.type as (typeof GALLERY_ACCEPTED_MIME)[number]
  if (!(GALLERY_ACCEPTED_MIME as readonly string[]).includes(mime)) {
    return { ...idle, error: 'Format foto harus JPEG, PNG, atau WebP.' }
  }
  if (file.size > GALLERY_MAX_FILE_BYTES) {
    return { ...idle, error: 'Ukuran foto melebihi batas 2 MB.' }
  }
  const caption = String(formData.get('caption') ?? '').trim() || null
  if (caption && caption.length > GALLERY_CAPTION_MAX) {
    return { ...idle, error: `Keterangan maksimal ${GALLERY_CAPTION_MAX} karakter.` }
  }
  const dimension = (key: string): number | null => {
    const raw = Number(formData.get(key))
    return Number.isInteger(raw) && raw > 0 && raw <= 10000 ? raw : null
  }
  const width = dimension('width')
  const height = dimension('height')

  const reader = await staffDataClient(identity)
  const album = await readAlbum(reader, albumId)
  if (!album) return { ...idle, error: 'Album tidak ditemukan.' }

  /* Bytes are always service-role traffic — the buckets carry no
     storage.objects policies for public roles (migration 21). */
  const service = createServiceRoleClient()
  const bucket = bucketForVisibility(album.visibility)
  const photoId = crypto.randomUUID()
  const path = galleryObjectPath(albumId, photoId, mime)
  const buffer = await file.arrayBuffer()
  const { error: uploadError } = await service.storage
    .from(bucket)
    .upload(path, buffer, { contentType: mime })
  if (uploadError) return { ...idle, error: 'Gagal mengunggah foto ke penyimpanan.' }

  const existing = await readAlbumPhotos(reader, albumId)
  const nextOrder =
    existing.length === 0 ? 0 : Math.max(...existing.map((p) => p.sort_order)) + 1

  const supabase = await writeClient(identity)
  const { error } = await supabase.from('gallery_photos').insert({
    id: photoId,
    album_id: albumId,
    bucket,
    storage_path: path,
    caption,
    sort_order: nextOrder,
    width,
    height,
    created_by: identity.user.id,
  })
  if (error) {
    await service.storage.from(bucket).remove([path])
    return { ...idle, error: 'Gagal menyimpan data foto.' }
  }
  refresh(albumId)
  return { ok: true, error: null, message: 'Foto ditambahkan.' }
}

export async function updateGalleryPhotoCaptionAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  const identity = await requireStaff()
  if (!isSupabaseConfigured()) return { ...idle, error: 'Layanan belum dikonfigurasi.' }
  const id = String(formData.get('id') ?? '').trim()
  const albumId = String(formData.get('album_id') ?? '').trim()
  if (!isUuid(id) || !isUuid(albumId)) return { ...idle, error: 'Foto tidak valid.' }
  const caption = String(formData.get('caption') ?? '').trim() || null
  if (caption && caption.length > GALLERY_CAPTION_MAX) {
    return { ...idle, error: `Keterangan maksimal ${GALLERY_CAPTION_MAX} karakter.` }
  }
  const supabase = await writeClient(identity)
  const { error } = await supabase
    .from('gallery_photos')
    .update({ caption })
    .eq('id', id)
  if (error) return { ...idle, error: 'Gagal menyimpan keterangan.' }
  refresh(albumId)
  return { ok: true, error: null, message: 'Keterangan disimpan.' }
}

/* Urutan: swap the photo with its neighbor in the album's ordered list and
   persist the new index of every row whose position changed. */
export async function moveGalleryPhotoAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  const identity = await requireStaff()
  if (!isSupabaseConfigured()) return { ...idle, error: 'Layanan belum dikonfigurasi.' }
  const id = String(formData.get('id') ?? '').trim()
  const albumId = String(formData.get('album_id') ?? '').trim()
  const direction = String(formData.get('direction') ?? '')
  if (!isUuid(id) || !isUuid(albumId) || (direction !== 'up' && direction !== 'down')) {
    return { ...idle, error: 'Perintah urutan tidak valid.' }
  }
  const reader = await staffDataClient(identity)
  const photos = await readAlbumPhotos(reader, albumId)
  const next = movePhotoOrder(photos.map((p) => p.id), id, direction)
  if (!next) return { ...idle, error: null, message: null }

  const supabase = await writeClient(identity)
  for (const [index, photoId] of next.entries()) {
    const current = photos.find((p) => p.id === photoId)
    if (!current || current.sort_order === index) continue
    const { error } = await supabase
      .from('gallery_photos')
      .update({ sort_order: index })
      .eq('id', photoId)
    if (error) return { ...idle, error: 'Gagal mengubah urutan foto.' }
  }
  refresh(albumId)
  return { ok: true, error: null, message: 'Urutan foto diperbarui.' }
}

export async function setGalleryCoverAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  const identity = await requireStaff()
  if (!isSupabaseConfigured()) return { ...idle, error: 'Layanan belum dikonfigurasi.' }
  const albumId = String(formData.get('album_id') ?? '').trim()
  const photoId = String(formData.get('photo_id') ?? '').trim()
  if (!isUuid(albumId) || !isUuid(photoId)) {
    return { ...idle, error: 'Sampul tidak valid.' }
  }
  const reader = await staffDataClient(identity)
  const photos = await readAlbumPhotos(reader, albumId)
  if (!photos.some((p) => p.id === photoId)) {
    return { ...idle, error: 'Foto bukan bagian album ini.' }
  }
  const supabase = await writeClient(identity)
  const { error } = await supabase
    .from('gallery_albums')
    .update({
      cover_photo_id: photoId,
      updated_at: new Date().toISOString(),
      updated_by: identity.user.id,
    })
    .eq('id', albumId)
  if (error) return { ...idle, error: 'Gagal mengatur sampul.' }
  refresh(albumId)
  return { ok: true, error: null, message: 'Sampul album diperbarui.' }
}

export async function deleteGalleryPhotoAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  const identity = await requireStaff()
  if (!isSupabaseConfigured()) return { ...idle, error: 'Layanan belum dikonfigurasi.' }
  const id = String(formData.get('id') ?? '').trim()
  const albumId = String(formData.get('album_id') ?? '').trim()
  if (!isUuid(id) || !isUuid(albumId)) return { ...idle, error: 'Foto tidak valid.' }

  const reader = await staffDataClient(identity)
  const photos = await readAlbumPhotos(reader, albumId)
  const photo = photos.find((p) => p.id === id)
  if (!photo) return { ...idle, error: 'Foto tidak ditemukan.' }

  const supabase = await writeClient(identity)
  const { error } = await supabase.from('gallery_photos').delete().eq('id', id)
  if (error) return { ...idle, error: 'Gagal menghapus foto.' }
  const { error: removeError } = await createServiceRoleClient()
    .storage.from(photo.bucket)
    .remove([photo.storage_path])
  if (removeError) {
    console.error('[galeri] orphaned object:', photo.storage_path, removeError.message)
  }
  refresh(albumId)
  return { ok: true, error: null, message: 'Foto dihapus.' }
}
