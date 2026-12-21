// Unit tests for src/lib/gallery/gallery.ts — run with:
//   node --test src/lib/gallery/gallery.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  bucketForVisibility,
  galleryObjectPath,
  galleryPublicObjectUrl,
  isGalleryVisibility,
  isMissingGalleryTable,
  isValidGalleryDate,
  movePhotoOrder,
  resolveCoverPhoto,
  GALLERY_PARENTS_BUCKET,
  GALLERY_PUBLIC_BUCKET,
} from './gallery.ts'

test('isGalleryVisibility mirrors the migration-21 CHECK', () => {
  assert.equal(isGalleryVisibility('public'), true)
  assert.equal(isGalleryVisibility('orang_tua'), true)
  assert.equal(isGalleryVisibility('PUBLIC'), false)
  assert.equal(isGalleryVisibility(''), false)
  assert.equal(isGalleryVisibility('private'), false)
})

test('bucketForVisibility maps audiences to buckets', () => {
  assert.equal(bucketForVisibility('public'), GALLERY_PUBLIC_BUCKET)
  assert.equal(bucketForVisibility('orang_tua'), GALLERY_PARENTS_BUCKET)
})

test('galleryObjectPath follows <album>/<photo>.<ext>', () => {
  assert.equal(
    galleryObjectPath('a1', 'p1', 'image/jpeg'),
    'a1/p1.jpg'
  )
  assert.equal(galleryObjectPath('a1', 'p1', 'image/png'), 'a1/p1.png')
  assert.equal(galleryObjectPath('a1', 'p1', 'image/webp'), 'a1/p1.webp')
})

test('isValidGalleryDate rejects impossible real-calendar dates', () => {
  assert.equal(isValidGalleryDate('2026-12-21'), true)
  assert.equal(isValidGalleryDate('2026-02-30'), false)
  assert.equal(isValidGalleryDate('2026-13-01'), false)
  assert.equal(isValidGalleryDate('21-12-2026'), false)
  assert.equal(isValidGalleryDate(''), false)
})

test('galleryPublicObjectUrl normalizes trailing slash', () => {
  assert.equal(
    galleryPublicObjectUrl('https://x.supabase.co/', 'a/b.jpg'),
    'https://x.supabase.co/storage/v1/object/public/gallery-public/a/b.jpg'
  )
})

test('resolveCoverPhoto prefers the explicit pick, then first photo', () => {
  const photos = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }]
  assert.equal(resolveCoverPhoto({ cover_photo_id: 'p2' }, photos), 'p2')
  assert.equal(resolveCoverPhoto({ cover_photo_id: null }, photos), 'p1')
  assert.equal(resolveCoverPhoto({ cover_photo_id: 'gone' }, photos), 'p1')
  assert.equal(resolveCoverPhoto({ cover_photo_id: null }, []), null)
})

test('movePhotoOrder swaps neighbors and rejects edge moves', () => {
  const ids = ['a', 'b', 'c']
  assert.deepEqual(movePhotoOrder(ids, 'b', 'up'), ['b', 'a', 'c'])
  assert.deepEqual(movePhotoOrder(ids, 'b', 'down'), ['a', 'c', 'b'])
  assert.equal(movePhotoOrder(ids, 'a', 'up'), null)
  assert.equal(movePhotoOrder(ids, 'c', 'down'), null)
  assert.equal(movePhotoOrder(ids, 'missing', 'up'), null)
})

test('isMissingGalleryTable matches PostgREST/PG not-found shapes', () => {
  assert.equal(isMissingGalleryTable({ code: 'PGRST205', message: 'x' }), true)
  assert.equal(isMissingGalleryTable({ code: '42P01', message: 'x' }), true)
  assert.equal(
    isMissingGalleryTable({
      message: "Could not find the table 'public.gallery_albums' in the schema cache",
    }),
    true
  )
  assert.equal(isMissingGalleryTable({ code: '23505', message: 'duplicate' }), false)
})
