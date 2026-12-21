// Refreshes profile/registry facts from the live Sekolah Kita Kemendikdasmen
// endpoints (verified 2026-12-17, semester_id 20261 = "2026/2027 Gasal"):
//   - homePage.profile.facts: adds Kurikulum PAUD Merdeka, penyelenggaraan
//     Pagi/5 hari, luas tanah 126 m², periode data; corrects siswa 75 -> 74
//     (live endpoint: 40 L + 34 P; the search index's "35 P" is stale)
//   - homePage.profile.body: mentions kurikulum + waktu penyelenggaraan
//   - siteSettings.operatingHours: "Pagi/5 hari" (registry value; no specific
//     days/hours are published by Dapodik)
// Sources + status: _backups/zakiyatul-athfal/REPORT.md
// Usage: node scripts/update-dapodik-2026.mjs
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

const fact = (key, value, label) => ({ _key: key, _type: 'object', value, label })

const home = await client.fetch(`*[_type=="homePage"][0]{_id}`)
await client
  .patch(home._id)
  .set({
    'profile.body':
      '{site} adalah kelompok belajar resmi di bawah Yayasan Sarimekar ' +
      'Sejahtera — terdaftar di Kemendikdasmen dengan SK pendirian ' +
      '421.1/1179.2-Disdik/2021 sejak 15 April 2021. Kami menyelenggarakan ' +
      'Kurikulum PAUD Merdeka pada waktu belajar pagi, lima hari sepekan. ' +
      'Rumah belajar kami berada di Perumahan Bumi Padma Blok D.8, Cipeujeuh, ' +
      'Pacet, Kab. Bandung — dekat dari Jl. Raya Pacet–Majalaya.',
    'profile.facts': [
      fact('npsn', '70010575', 'NPSN'),
      fact('akreditasi', 'B', 'Akreditasi'),
      fact('berdiri', '2021', 'Tahun Berdiri'),
      fact('kurikulum', 'PAUD Merdeka', 'Kurikulum'),
      fact('penyelenggaraan', 'Pagi/5 hari', 'Penyelenggaraan'),
      fact('luas-tanah', '126 m²', 'Luas Tanah'),
      fact('guru', '6', 'Guru'),
      fact('siswa', '74', 'Siswa (40 L · 34 P)'),
      fact('rombel', '5', 'Rombel'),
      fact('periode', 'Gasal 2026/2027', 'Data per Semester'),
    ],
  })
  .commit()
console.log('homePage.profile updated')

const site = await client.fetch(`*[_type=="siteSettings"][0]{_id}`)
await client
  .patch(site._id)
  .set({ operatingHours: 'Pagi/5 hari' })
  .commit()
console.log('siteSettings.operatingHours set')

console.log('done.')
