// Integration tests: mocked Sanity fixtures — same shape the GROQ queries in
// queries.ts return — fed through the resolvers to prove CMS values reach the
// render gates. Studio-side authenticated editing is not exercised here (it
// needs an owner session and remains manually unverified). Run: npm test.
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  programsFallback,
  resolveHomePage,
  resolvePrograms,
} from '../../content/defaults.ts'
import { resolveSite } from '../site.ts'
import { programContohTemplate } from '../../../sanity/templates.ts'

/* Shaped exactly like `*[_type == "siteSettings"][0] {...}` in queries.ts. */
const siteSettingsFixture = {
  _id: 'siteSettings',
  _type: 'siteSettings',
  siteName: 'Zakiyatul Athfal',
  tagline: 'Kelompok Belajar',
  contactPhone: '0811-2153-894 (Bu Fera) / 0822-1695-0012 (Bu Lilis)',
  whatsappNumber: '628112153894',
  address:
    'Perum Bumi Padma, Jl. Raya Pacet–Majalaya Km. 7, Desa Cipeujeuh, Kec. Pacet, Kab. Bandung, Jawa Barat 40385',
  operatingHours: 'Pagi/5 hari',
}

/* Shaped exactly like the `admission` object the getHomePage query fetches. */
const homePageFixture = {
  _id: 'homePage',
  _type: 'homePage',
  admission: {
    title: 'Mulai dari sebuah kunjungan singkat.',
    requirements: [
      'Fotokopi akta kelahiran',
      'Fotokopi kartu keluarga',
      'Pas foto anak 3×4',
    ],
    scheduleNote: 'Pendaftaran dibuka setiap hari kerja (contoh)',
    feeNote: 'Biaya dibayarkan per semester (contoh)',
  },
}

/* Shaped exactly like a `*[_type == "program" && isActive == true]` row. */
const programFixture = {
  _id: 'program-contoh-kelompok-bermain',
  _type: 'program',
  title: 'Kelompok Bermain',
  slug: { current: 'kelompok-bermain' },
  shortDescription: 'Kelompok bermain untuk anak usia prasekolah.',
  duration: '1 tahun ajaran',
  ageGroup: '2–4 Tahun',
  features: ['Kemandirian & rutinitas harian'],
  schedule: 'Senin–Jumat, 07.30–11.30 (contoh — bukan jadwal resmi)',
  fee: 'SPP Rp 350.000/bulan (contoh — bukan ketetapan resmi)',
  requirements: ['Fotokopi akta kelahiran', 'Fotokopi kartu keluarga'],
  isActive: true,
  order: 1,
}

test('CMS siteSettings name reaches the resolved site identity', () => {
  const site = resolveSite(siteSettingsFixture)
  assert.equal(site.name, 'Zakiyatul Athfal')
  assert.equal(site.tagline, 'Kelompok Belajar')
  assert.equal(site.phone, siteSettingsFixture.contactPhone)
  assert.equal(site.whatsappNumber, '628112153894')
})

test('CMS admission operational fields reach the render gate', () => {
  const home = resolveHomePage(homePageFixture)
  assert.deepEqual(home.admission.requirements, [
    'Fotokopi akta kelahiran',
    'Fotokopi kartu keluarga',
    'Pas foto anak 3×4',
  ])
  assert.equal(
    home.admission.scheduleNote,
    'Pendaftaran dibuka setiap hari kerja (contoh)'
  )
  assert.equal(home.admission.feeNote, 'Biaya dibayarkan per semester (contoh)')
  // Same condition page.tsx uses to render .admissions-info.
  const gate =
    home.admission.requirements.length ||
    home.admission.scheduleNote ||
    home.admission.feeNote
  assert.ok(gate)
})

test('empty CMS operational fields keep the render gates closed', () => {
  const home = resolveHomePage({ _id: 'homePage', admission: {} })
  assert.deepEqual(home.admission.requirements, [])
  assert.equal(home.admission.scheduleNote, null)
  assert.equal(home.admission.feeNote, null)
  const gate =
    home.admission.requirements.length ||
    home.admission.scheduleNote ||
    home.admission.feeNote
  assert.ok(!gate)

  const [p] = resolvePrograms([{ ...programFixture, schedule: '  ', fee: '', requirements: [' '] }])
  assert.equal(p.schedule, null)
  assert.equal(p.fee, null)
  assert.deepEqual(p.requirements, [])
  // Same condition page.tsx uses to render .program-card__meta.
  assert.ok(!(p.schedule || p.fee || p.requirements?.length))
})

test('CMS program operational fields reach the card meta gate', () => {
  const [p] = resolvePrograms([programFixture])
  assert.equal(p.schedule, programFixture.schedule)
  assert.equal(p.fee, programFixture.fee)
  assert.deepEqual(p.requirements, programFixture.requirements)
  assert.ok(p.schedule || p.fee || p.requirements?.length)
})

test('resolvePrograms falls back only when the CMS has no programs', () => {
  assert.equal(resolvePrograms(null), programsFallback)
  assert.equal(resolvePrograms([]), programsFallback)
  assert.equal(resolvePrograms([programFixture])[0].title, 'Kelompok Bermain')
})

test('contoh template is creation-only, inactive, and fully marked', () => {
  const t = programContohTemplate
  assert.equal(t.schemaType, 'program')
  assert.equal(t.value.isActive, false)
  // Every user-facing estimate carries the "(contoh" marker — never reads as
  // a ketetapan resmi.
  for (const value of [
    t.value.title,
    t.value.shortDescription,
    t.value.duration,
    t.value.ageGroup,
    t.value.schedule,
    t.value.fee,
    ...t.value.features,
    ...t.value.requirements,
  ]) {
    assert.match(value, /contoh/i)
  }
  // Template output flows through the same resolver as a live doc.
  const [p] = resolvePrograms([
    { _id: 'draft', slug: { current: 'contoh' }, ...t.value },
  ])
  assert.ok(p.schedule && p.fee && p.requirements.length)
})
