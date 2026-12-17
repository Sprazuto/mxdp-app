// Unit tests for src/lib/site.ts — run with: node --test src/lib/site.test.mjs
// .mjs on purpose: Node strips types from the imported .ts module, and the
// file stays out of tsconfig's src/**/*.ts project typecheck.
import test from 'node:test'
import assert from 'node:assert/strict'

import { phoneEntries, SITE, resolveDemoForms, resolveSite, resolveSiteUrl, whatsappHref } from './site.ts'
import { DEFAULT_THEME } from './theme.ts'

test('resolveSite(null) falls back to SITE defaults with null contacts', () => {
  const site = resolveSite(null)
  assert.equal(site.name, SITE.name)
  assert.equal(site.fullName, SITE.fullName)
  assert.equal(site.tagline, SITE.tagline)
  assert.equal(site.url, SITE.url)
  assert.equal(site.description, SITE.description)
  assert.equal(site.email, null)
  assert.equal(site.phone, null)
  assert.equal(site.whatsappNumber, null)
  assert.equal(site.address, null)
  assert.equal(site.hours, null)
  assert.equal(site.demoForms, SITE.demoForms)
  assert.deepEqual(site.social, {})
  assert.deepEqual(site.seo, { title: null, description: null, ogImageUrl: null })
})

test('resolveSite exposes null image URLs and the default theme', () => {
  const site = resolveSite(null)
  assert.equal(site.logoUrl, null)
  assert.equal(site.faviconUrl, null)
  assert.deepEqual(site.theme, DEFAULT_THEME)
})

test('resolveSite treats empty and whitespace CMS values as missing', () => {
  const site = resolveSite({
    _id: 'siteSettings',
    siteName: '   ',
    siteDescription: '',
    contactEmail: ' ',
    whatsappNumber: '',
    operatingHours: '\n',
    socialMedia: { instagram: '', facebook: '  ' },
    seo: { defaultTitle: '', defaultDescription: '   ' },
  })
  assert.equal(site.name, SITE.name)
  assert.equal(site.description, SITE.description)
  assert.equal(site.email, null)
  assert.equal(site.whatsappNumber, null)
  assert.equal(site.hours, null)
  assert.deepEqual(site.social, {})
  assert.equal(site.seo.title, null)
  assert.equal(site.seo.description, null)
})

test('resolveSite merges partial CMS data over SITE defaults', () => {
  const site = resolveSite({
    _id: 'siteSettings',
    siteName: 'Sekolah Ceria',
    siteDescription: 'Deskripsi dari CMS.',
    contactEmail: 'halo@sekolahceria.sch.id',
    socialMedia: { instagram: 'https://instagram.com/sekolahceria' },
    seo: { defaultTitle: 'Sekolah Ceria — TK & Kelompok Bermain' },
  })
  assert.equal(site.name, 'Sekolah Ceria')
  assert.equal(site.fullName, 'Sekolah Ceria')
  assert.equal(site.description, 'Deskripsi dari CMS.')
  assert.equal(site.email, 'halo@sekolahceria.sch.id')
  // Contacts not set in CMS stay null — no invented fallbacks.
  assert.equal(site.phone, null)
  assert.equal(site.whatsappNumber, null)
  assert.equal(site.address, null)
  assert.equal(site.hours, null)
  assert.deepEqual(site.social, { instagram: 'https://instagram.com/sekolahceria' })
  assert.equal(site.seo.title, 'Sekolah Ceria — TK & Kelompok Bermain')
  assert.equal(site.seo.description, null)
})

test('resolveSite uses full CMS data for every mapped field', () => {
  const site = resolveSite({
    _id: 'siteSettings',
    siteName: '  Sekolah Pelangi  ',
    siteDescription: 'Sekolah ramah anak.',
    contactEmail: 'info@pelangi.sch.id',
    contactPhone: '+62 21 555 123',
    whatsappNumber: '6281234567890',
    address: 'Jl. Kenanga No. 7, Bandung',
    mapsUrl: 'https://maps.google.com/?cid=123',
    operatingHours: 'Senin–Jumat, 07.30–15.00',
    socialMedia: {
      instagram: 'https://instagram.com/pelangi',
      facebook: 'https://facebook.com/pelangi',
      youtube: 'https://youtube.com/@pelangi',
      tiktok: 'https://tiktok.com/@pelangi',
    },
    seo: {
      defaultTitle: 'Sekolah Pelangi',
      defaultDescription: 'Meta description CMS.',
    },
  })
  assert.equal(site.name, 'Sekolah Pelangi')
  assert.equal(site.fullName, 'Sekolah Pelangi')
  assert.equal(site.description, 'Sekolah ramah anak.')
  assert.equal(site.email, 'info@pelangi.sch.id')
  assert.equal(site.phone, '+62 21 555 123')
  assert.equal(site.whatsappNumber, '6281234567890')
  assert.equal(site.address, 'Jl. Kenanga No. 7, Bandung')
  assert.equal(site.mapsUrl, 'https://maps.google.com/?cid=123')
  assert.equal(site.hours, 'Senin–Jumat, 07.30–15.00')
  assert.deepEqual(site.social, {
    instagram: 'https://instagram.com/pelangi',
    facebook: 'https://facebook.com/pelangi',
    youtube: 'https://youtube.com/@pelangi',
    tiktok: 'https://tiktok.com/@pelangi',
  })
  assert.equal(site.seo.title, 'Sekolah Pelangi')
  assert.equal(site.seo.description, 'Meta description CMS.')
  // Non-CMS fields always come from SITE.
  assert.equal(site.tagline, SITE.tagline)
  assert.equal(site.url, SITE.url)
  assert.equal(site.demoForms, SITE.demoForms)
})

test('resolveSiteUrl prefers NEXT_PUBLIC_SITE_URL and normalizes it', () => {
  assert.equal(
    resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: 'https://sekolah.example.com/' }),
    'https://sekolah.example.com'
  )
  // Bare hostnames get https://.
  assert.equal(
    resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: 'sekolah.example.com' }),
    'https://sekolah.example.com'
  )
  // Explicit http:// is preserved (local testing).
  assert.equal(
    resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: 'http://localhost:4000' }),
    'http://localhost:4000'
  )
  // Beats the Vercel fallback when both are set.
  assert.equal(
    resolveSiteUrl({
      NEXT_PUBLIC_SITE_URL: 'sekolah.example.com',
      VERCEL_PROJECT_PRODUCTION_URL: 'app.vercel.app',
    }),
    'https://sekolah.example.com'
  )
})

test('resolveSiteUrl falls back to the Vercel production domain then localhost', () => {
  assert.equal(
    resolveSiteUrl({ VERCEL_PROJECT_PRODUCTION_URL: 'my-app.vercel.app' }),
    'https://my-app.vercel.app'
  )
  assert.equal(
    resolveSiteUrl({ VERCEL_PROJECT_PRODUCTION_URL: '  my-app.vercel.app/  ' }),
    'https://my-app.vercel.app'
  )
  assert.equal(resolveSiteUrl({}), 'http://localhost:3000')
  assert.equal(
    resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: '   ', VERCEL_PROJECT_PRODUCTION_URL: '' }),
    'http://localhost:3000'
  )
})

test('resolveDemoForms is on unless the value is exactly false', () => {
  assert.equal(resolveDemoForms(undefined), true)
  assert.equal(resolveDemoForms(null), true)
  assert.equal(resolveDemoForms(''), true)
  assert.equal(resolveDemoForms('true'), true)
  assert.equal(resolveDemoForms('1'), true)
  assert.equal(resolveDemoForms('false'), false)
  assert.equal(resolveDemoForms(' FALSE '), false)
})

test('whatsappHref builds a wa.me link only when a number exists', () => {
  assert.equal(whatsappHref(resolveSite(null), 'Halo'), null)
  const site = resolveSite({ _id: 's', whatsappNumber: '6281234567890' })
  assert.equal(
    whatsappHref(site, 'Halo Sekolah'),
    'https://wa.me/6281234567890?text=Halo%20Sekolah'
  )
})

test('phoneEntries splits a combined contactPhone into separate dialable links', () => {
  assert.deepEqual(
    phoneEntries('0811-2153-894 (Bu Fera) / 0822-1695-0012 (Bu Lillis)'),
    [
      { label: '0811-2153-894 (Bu Fera)', tel: '08112153894' },
      { label: '0822-1695-0012 (Bu Lillis)', tel: '082216950012' },
    ]
  )
})

test('phoneEntries keeps a single number as one entry (white-label unchanged)', () => {
  assert.deepEqual(phoneEntries('022-1234-567'), [
    { label: '022-1234-567', tel: '0221234567' },
  ])
  assert.deepEqual(phoneEntries(' +62 811-222-333 '), [
    { label: '+62 811-222-333', tel: '+62811222333' },
  ])
})

test('phoneEntries tolerates other separators, empty segments and missing input', () => {
  assert.deepEqual(phoneEntries('08123 ; 08456 | 08789'), [
    { label: '08123', tel: '08123' },
    { label: '08456', tel: '08456' },
    { label: '08789', tel: '08789' },
  ])
  assert.deepEqual(phoneEntries('08111 / / 08222 / '), [
    { label: '08111', tel: '08111' },
    { label: '08222', tel: '08222' },
  ])
  assert.deepEqual(phoneEntries(null), [])
  assert.deepEqual(phoneEntries(undefined), [])
  assert.deepEqual(phoneEntries(''), [])
})

test('phoneEntries flags segments without a dialable number', () => {
  assert.deepEqual(phoneEntries('Telepon sekolah / 08111'), [
    { label: 'Telepon sekolah', tel: null },
    { label: '08111', tel: '08111' },
  ])
})
