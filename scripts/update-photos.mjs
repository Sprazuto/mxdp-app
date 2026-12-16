// Uploads license-free photos to Sanity and wires them into the site:
//   - homePage.environment.items[*].image  (one photo per ruang/fasilitas)
//   - four teacher documents with portrait photos
// Image sources + licenses are documented in _backups/zakiyatul-athfal/REPORT.md.
// Usage: node scripts/update-photos.mjs
import { createClient } from '@sanity/client'
import { createReadStream } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from 'dotenv'

config({ path: '.env.local' })

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const IMG = path.join(__dirname, 'photos-src')

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID,
  dataset: process.env.NEXT_PUBLIC_SANITY_DATASET || 'production',
  apiVersion: '2024-01-01',
  token: process.env.SANITY_API_TOKEN,
  useCdn: false,
})

const ENV_PHOTOS = [
  // keyed by the item's `name` so the patch survives reordering
  { name: 'Ruang Kelas Cerah', file: 'unsplash-1567746455504-cb3213f8f5b8.jpg', alt: 'Interior ruang kelas PAUD yang terang dengan sudut aktivitas berwarna' },
  { name: 'Taman Bermain Luar', file: 'flickr-a2e51591-playground.jpg', alt: 'Anak-anak bermain di taman bermain luar ruangan' },
  { name: 'Pojok Baca & Cerita', file: 'flickr-f3129734-books.jpg', alt: 'Keranjang buku cerita bergambar di pojok baca' },
  { name: 'Studio Seni & Kreasi', file: 'unsplash-1503454537195-1dcabb73ffb9.jpg', alt: 'Anak bereksperimen dengan cat dan warna' },
  { name: 'Sudut Balok & Mainan Edukasi', file: 'unsplash-1587654780291-39c9404d746b.jpg', alt: 'Anak menyusun balok edukasi berwarna' },
  { name: 'Sudut Makan Bersama', file: 'flickr-ce1ae76b-snack.jpg', alt: 'Anak-anak makan bersama di meja' },
  { name: 'Toilet & Sanitasi Anak', file: 'flickr-81e3eb64-handwash.jpg', alt: 'Anak mencuci tangan di wastafel setinggi anak' },
  { name: 'Area Istirahat', file: 'flickr-d24dde17-nap.jpg', alt: 'Anak beristirahat dengan selimut hangat' },
]

const TEACHERS = [
  {
    _id: 'teacher-montessori',
    name: 'Ibu Ratna Dewi',
    role: 'Pendamping kelompok Montessori',
    specialties: ['Motorik & sensorik', 'Bahasa awal', 'Sosial-emosional'],
    photo: 'unsplash-1573497019940-1c28c88b4f3e.jpg',
    order: 1,
  },
  {
    _id: 'teacher-kelompok-bermain',
    name: 'Ibu Sari Wulandari',
    role: 'Pendamping kelompok usia 2–4 tahun',
    specialties: ['Kemandirian & rutinitas', 'Pre-literasi', 'Bermain peran & seni'],
    photo: 'unsplash-1544005313-94ddf0286df2.jpg',
    order: 2,
  },
  {
    _id: 'teacher-tk-a',
    name: 'Ibu Maya Kusuma',
    role: 'Pendamping kelompok usia 4–5 tahun',
    specialties: ['Literasi & numerasi awal', 'Proyek tematik', 'Sosial-emosional'],
    photo: 'unsplash-1567532939604-b6b5b0db2604.jpg',
    order: 3,
  },
  {
    _id: 'teacher-tk-b',
    name: 'Ibu Dian Puspita',
    role: 'Pendamping kelompok usia 5–6 tahun',
    specialties: ['Kesiapan calistung', 'Kemandirian belajar', 'Transisi ke SD'],
    photo: 'unsplash-1580489944761-15a19d654956.jpg',
    order: 4,
  },
]

async function upload(file) {
  const asset = await client.assets.upload('image', createReadStream(path.join(IMG, file)), { filename: file })
  console.log('uploaded', file, '→', asset._id)
  return asset._id
}

const imageField = (ref, alt) => ({
  _type: 'image',
  asset: { _type: 'reference', _ref: ref },
  alt,
})

// 1 — environment photos ----------------------------------------------------
const home = await client.fetch(`*[_type=="homePage"][0]{_id, environment{items}}`)
if (!home?._id) throw new Error('homePage document not found')

const items = home.environment?.items ?? []
const patches = {}
for (const p of ENV_PHOTOS) {
  const idx = items.findIndex((it) => it.name === p.name)
  if (idx === -1) {
    console.warn('item not found:', p.name)
    continue
  }
  const ref = await upload(p.file)
  patches[`environment.items[${idx}].image`] = imageField(ref, p.alt)
}
await client.patch(home._id).set(patches).commit()
console.log('environment items patched:', Object.keys(patches).length)

// 2 — teacher portraits -----------------------------------------------------
for (const t of TEACHERS) {
  const ref = await upload(t.photo)
  await client.createOrReplace({
    _id: t._id,
    _type: 'teacher',
    name: t.name,
    slug: { _type: 'slug', current: t._id.replace('teacher-', '') },
    role: t.role,
    photo: imageField(ref, `Potret ${t.name}`),
    specialties: t.specialties,
    order: t.order,
  })
  console.log('teacher created:', t._id)
}

console.log('done.')
