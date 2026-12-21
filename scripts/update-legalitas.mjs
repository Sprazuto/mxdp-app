// Seeds the four registry-verified legalDocument docs for KB Zakiyatul
// Athfal (NPSN 70010575) — the content behind the public /legalitas page.
// Only registry data is written; `file` stays empty so each card offers the
// generated "Ringkasan Data Registry" PDF until the owner uploads the real
// scans in Studio. Idempotent: createOrReplace on fixed ids, no deletes.
// Backup of the full dataset is written to _backups/ before mutating.
// Usage: node scripts/update-legalitas.mjs
import { createClient } from '@sanity/client'
import { config } from 'dotenv'
import { mkdirSync, writeFileSync } from 'node:fs'

config({ path: '.env.local' })

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID,
  dataset: process.env.NEXT_PUBLIC_SANITY_DATASET || 'production',
  apiVersion: '2024-01-01',
  token: process.env.SANITY_API_TOKEN,
  useCdn: false,
})

const BACKUP_DIR = '_backups/zakiyatul-athfal'
const BACKUP_FILE = `${BACKUP_DIR}/sanity-dataset-20261221-pre-legalitas.json`

const DOCS = [
  {
    _id: 'legalDocument-sk-pendirian',
    title: 'SK Pendirian & Izin Operasional',
    documentNumber: '421.1/1179.2-Disdik/2021',
    issuer: 'Dinas Pendidikan Kabupaten Bandung',
    issuedDate: '2021-04-15',
    summary:
      'Surat keputusan pendirian dan izin operasional — KB Zakiyatul ' +
      'Athfal resmi berdiri sejak 15 April 2021.',
    order: 1,
  },
  {
    _id: 'legalDocument-akreditasi',
    title: 'Akreditasi Sekolah',
    issuer: 'BAN PAUD & PNF',
    summary:
      'Peringkat akreditasi B tercatat pada profil resmi Kemendikdasmen ' +
      '(NPSN 70010575).',
    order: 2,
  },
  {
    _id: 'legalDocument-npsn',
    title: 'Nomor Pokok Satuan Pendidikan Nasional (NPSN)',
    documentNumber: '70010575',
    issuer: 'Kemendikdasmen — Data Pokok Pendidikan (Dapodik)',
    summary:
      'NPSN resmi KB Zakiyatul Athfal, terdaftar pada Data Pokok ' +
      'Pendidikan Kemendikdasmen.',
    order: 3,
  },
  {
    _id: 'legalDocument-yayasan',
    title: 'Yayasan Penyelenggara',
    summary:
      'KB Zakiyatul Athfal diselenggarakan oleh Yayasan Sarimekar ' +
      'Sejahtera.',
    order: 4,
  },
]

/* Full-dataset backup before mutating — same convention as the other
   _backups/zakiyatul-athfal snapshots. */
const allDocs = await client.fetch('*[]')
mkdirSync(BACKUP_DIR, { recursive: true })
writeFileSync(BACKUP_FILE, JSON.stringify(allDocs, null, 2))
console.log(`backup: ${allDocs.length} docs → ${BACKUP_FILE}`)

for (const doc of DOCS) {
  const res = await client.createOrReplace({
    _type: 'legalDocument',
    provenance: 'terverifikasi',
    ...doc,
  })
  console.log(`${res._id}: ok`)
}
console.log('done.')
