/* Client-side resize/compress before upload — keeps free-tier storage
   small (a 1600px JPEG lands around 150–500 KB) and every upload far under
   the server-action body limit. Browser-only: uses createImageBitmap +
   canvas, so nothing here may be imported by an RSC module. */
import {
  GALLERY_JPEG_QUALITY,
  GALLERY_MAX_DIMENSION,
} from './gallery.ts'

export interface CompressedGalleryImage {
  blob: Blob
  width: number
  height: number
}

async function decode(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file)
  } catch {
    /* Some Safari builds reject certain JPEGs in createImageBitmap — fall
       back to the <img> decode path. */
    const url = URL.createObjectURL(file)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      const bitmap = await createImageBitmap(img)
      return bitmap
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}

async function encode(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('encode failed'))),
      'image/jpeg',
      quality
    )
  })
}

/* Hard cap we promise the server — rejects pathological outputs instead of
   letting a >1 MB FormData fail opaquely at the action boundary. */
const MAX_OUTPUT_BYTES = 900 * 1024

export async function compressGalleryImage(file: File): Promise<CompressedGalleryImage> {
  const bitmap = await decode(file)
  const scale = Math.min(1, GALLERY_MAX_DIMENSION / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas unavailable')
  /* JPEG has no alpha — flatten onto white so transparent PNGs do not turn
     black. */
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  let blob = await encode(canvas, GALLERY_JPEG_QUALITY)
  for (const q of [0.72, 0.62, 0.52]) {
    if (blob.size <= MAX_OUTPUT_BYTES) break
    blob = await encode(canvas, q)
  }
  if (blob.size > MAX_OUTPUT_BYTES) {
    throw new Error('Foto tetap terlalu besar setelah kompresi.')
  }
  return { blob, width, height }
}
