// Wires the REAL school assets found in public sources into the CMS:
//   - environment.items gets a 9th card with the school's official photo
//     (uploaded by the school operator to its Sekolah Kita Kemendikdasmen
//     profile — file.data.kemendikdasmen.go.id/sekolahkita/70/7001/70010575-1.jpg)
//   - siteSettings contactPhone/whatsappNumber from the school's own public
//     registration banner (visible in the same photo)
//   - teacher doc for the registered head of school (Euis Nurjamilah, S.Ag —
//     Dapodik via daftarsekolah.net). No photo → EducatorBadge initials;
//     a real name is never paired with a stock portrait.
// Sources + status: _backups/zakiyatul-athfal/REPORT.md
// Usage: node scripts/update-real-assets.mjs
import { createClient } from '@sanity/client'
import { createReadStream } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from 'dotenv'

config({ path: '.env.local' })

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID,
  dataset: process.env.NEXT_PUBLIC_SANITY_DATASET || 'production',
  apiVersion: '2024-01-01',
  token: process.env.SANITY_API_TOKEN,
  useCdn: false,
})

const asset = await client.assets.upload(
  'image',
  createReadStream(path.join(__dirname, 'photos-src', 'real-70010575-1.jpg')),
  { filename: 'kb-zakiyatul-athfal-gedung.jpg' }
)
console.log('uploaded real photo →', asset._id)

const home = await client.fetch(`*[_type=="homePage"][0]{_id, environment{items[]{name}}}`)
const items = home.environment?.items ?? []
if (items.some((it) => it.name === 'Gedung Sekolah')) {
  console.log('Gedung Sekolah item already present — skipping append')
} else {
  await client
    .patch(home._id)
    .setIfMissing({ 'environment.items': [] })
    .append('environment.items', [
      {
        _type: 'object',
        _key: 'gedung-sekolah',
        icon: 'door',
        name: 'Gedung Sekolah',
        description:
          'Rumah belajar di Perumahan Bumi Padma — mudah dijangkau dari Jl. Raya Pacet–Majalaya Km. 7.',
        image: {
          _type: 'image',
          asset: { _type: 'reference', _ref: asset._id },
          alt: 'Gedung KB Zakiyatul Athfal di Perumahan Bumi Padma, Pacet',
        },
      },
    ])
    .commit()
  console.log('environment.items += Gedung Sekolah')
}

const site = await client.fetch(`*[_type=="siteSettings"][0]{_id}`)
await client
  .patch(site._id)
  .set({
    contactPhone: '0811-2153-894 (Bu Fera) / 0822-1695-0012 (Bu Lillis)',
    whatsappNumber: '628112153894',
  })
  .commit()
console.log('siteSettings contact updated')

await client.createOrReplace({
  _id: 'teacher-kepala-sekolah',
  _type: 'teacher',
  name: 'Euis Nurjamilah, S.Ag',
  slug: { _type: 'slug', current: 'euis-nurjamilah' },
  role: 'Kepala Sekolah',
  specialties: ['Administrasi & manajemen', 'Kurikulum PAUD Merdeka', 'Kemitraan orang tua'],
  order: 0,
})
console.log('teacher created: teacher-kepala-sekolah')

console.log('done.')
