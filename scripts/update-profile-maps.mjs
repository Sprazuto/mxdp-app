// Promotes the REAL school assets to a dedicated profile section + Maps link:
//   - homePage.profile: the school's official Sekolah Kita photo (asset already
//     uploaded by update-real-assets.mjs) shown large, with registry facts from
//     Kemendikdasmen Dapodik (NPSN 70010575, akreditasi B, SK
//     421.1/1179.2-Disdik/2021, berdiri 15 April 2021, 6 guru/75 siswa/5 rombel)
//   - siteSettings.mapsUrl: the school's real Google Maps listing
//     (place cid 0x2323deb791e8f3c1, coords -7.0906336,107.7133233)
// Sources + status: _backups/zakiyatul-athfal/REPORT.md
// Usage: node scripts/update-profile-maps.mjs
import { createClient } from '@sanity/client'
import { config } from 'dotenv'

config({ path: '.env.local' })

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID,
  dataset: process.env.NEXT_PUBLIC_SANITY_DATASET || 'production',
  apiVersion: '2024-01-01',
  token: process.env.SANITY_API_TOKEN,
  useCdn: false,
})

const REAL_PHOTO_ASSET =
  'image-635695909fc4f5fa63294f68eb0cf8b76c0d9279-1028x628-jpg'

const home = await client.fetch(`*[_type=="homePage"][0]{_id}`)
await client
  .patch(home._id)
  .set({
    profile: {
      _type: 'object',
      label: 'Profil Sekolah',
      title: 'Sekolah kecil resmi di jantung Perumahan Bumi Padma.',
      body:
        '{site} adalah kelompok belajar resmi di bawah Yayasan Sarimekar ' +
        'Sejahtera — terdaftar di Kemendikdasmen dengan SK pendirian ' +
        '421.1/1179.2-Disdik/2021 sejak 15 April 2021. Rumah belajar kami ' +
        'berada di Perumahan Bumi Padma Blok D.8, Cipeujeuh, Pacet, Kab. ' +
        'Bandung — dekat dari Jl. Raya Pacet–Majalaya.',
      image: {
        _type: 'image',
        asset: { _type: 'reference', _ref: REAL_PHOTO_ASSET },
        alt: 'Gedung KB Zakiyatul Athfal di Perumahan Bumi Padma, Pacet — foto resmi dari profil Sekolah Kita Kemendikdasmen',
      },
      facts: [
        { _key: 'npsn', _type: 'object', value: '70010575', label: 'NPSN' },
        { _key: 'akreditasi', _type: 'object', value: 'B', label: 'Akreditasi' },
        { _key: 'berdiri', _type: 'object', value: '2021', label: 'Tahun Berdiri' },
        { _key: 'guru', _type: 'object', value: '6', label: 'Guru' },
        { _key: 'siswa', _type: 'object', value: '75', label: 'Siswa' },
        { _key: 'rombel', _type: 'object', value: '5', label: 'Rombel' },
      ],
    },
  })
  .commit()
console.log('homePage.profile set')

const site = await client.fetch(`*[_type=="siteSettings"][0]{_id}`)
await client
  .patch(site._id)
  .set({ mapsUrl: 'https://maps.google.com/?cid=2532112295520695233' })
  .commit()
console.log('siteSettings.mapsUrl set')

console.log('done.')
