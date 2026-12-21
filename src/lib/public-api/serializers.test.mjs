// Unit tests for src/lib/public-api/serializers.ts — run with: npm test
// .mjs on purpose: Node strips types from the imported .ts module, and the
// file stays out of tsconfig's src/**/*.ts project typecheck.
import test from 'node:test'
import assert from 'node:assert/strict'

import { resolveSite } from '../site.ts'
import { resolveHomePage } from '../../content/defaults.ts'
import { toPublicAdmission, toPublicProgram, toPublicSite } from './serializers.ts'

const site = resolveSite(null)
const home = resolveHomePage(null)

test('toPublicSite exposes only public fields with a nested contact block', () => {
  const out = toPublicSite(site)
  assert.equal(out.name, site.name)
  assert.equal(out.url, site.url)
  assert.deepEqual(Object.keys(out.contact).sort(), [
    'address',
    'email',
    'hours',
    'mapsUrl',
    'phone',
    'phones',
    'whatsappNumber',
  ])
  // Internal ops flags never leave the serializer.
  assert.ok(!('demoForms' in out))
  assert.ok(!JSON.stringify(out).includes('demoForms'))
  assert.equal(out.contact.email, null)
  assert.equal(out.contact.phone, null)
  assert.deepEqual(out.contact.phones, [])
})

test('toPublicSite splits free-text phone into dialable entries', () => {
  const withPhone = { ...site, phone: '0811-222-333 / 0822-444-555 (Bu Guru)' }
  const out = toPublicSite(withPhone)
  assert.deepEqual(out.contact.phones, [
    { label: '0811-222-333', tel: '0811222333' },
    { label: '0822-444-555 (Bu Guru)', tel: '0822444555' },
  ])
})

const programFixture = {
  _id: 'prog-9',
  title: 'Kelas *Bermain*',
  slug: { current: 'kelas-bermain' },
  shortDescription: 'Bermain di {site}',
  fullDescription: { _type: 'array', blocks: [] },
  thumbnail: { _type: 'image', asset: { _ref: 'image-abc', _type: 'reference' } },
  duration: '3 jam',
  ageGroup: '4-5 tahun',
  features: ['Sensorik', 'Motorik'],
  schedule: '  Senin–Rabu  ',
  fee: null,
  requirements: ['Fotokopi akta', '  '],
  isActive: true,
  order: 2,
}

test('toPublicProgram drops internal/provenance fields and resolves copy', () => {
  const out = toPublicProgram(programFixture, 'Sekolah Uji', 'https://cdn.example/img.png')
  assert.equal(out.title, 'Kelas Bermain') // *emphasis* markers stripped
  assert.equal(out.shortDescription, 'Bermain di Sekolah Uji') // {site} interpolated
  assert.equal(out.slug, 'kelas-bermain')
  assert.equal(out.imageUrl, 'https://cdn.example/img.png')
  assert.deepEqual(out.requirements, ['Fotokopi akta']) // blank entries dropped
  // Raw Sanity fields are gone.
  for (const key of ['_id', '_type', 'isActive', 'order', 'thumbnail', 'fullDescription']) {
    assert.ok(!(key in out), `${key} must not be exposed`)
  }
  assert.ok(!JSON.stringify(out).includes('image-abc'))
  assert.ok(!JSON.stringify(out).includes('prog-9'))
})

test('toPublicAdmission mirrors the homepage step rule', () => {
  // No WhatsApp configured → generic steps only.
  const noWa = toPublicAdmission(home.admission, site, home)
  assert.deepEqual(
    noWa.steps.map((s) => s.title),
    home.admission.steps.map((s) => s.title)
  )

  // WhatsApp configured → whatsappStep replaces the generic first step.
  const withWa = { ...site, whatsappNumber: '6281234567890' }
  const wa = toPublicAdmission(home.admission, withWa, home)
  assert.equal(wa.steps[0].title, home.admission.whatsappStep.title.replaceAll('{site}', withWa.name))
  assert.equal(wa.steps.length, home.admission.steps.length)
  assert.equal(wa.contact.whatsappNumber, '6281234567890')
  assert.match(wa.contact.whatsappVisitUrl, /^https:\/\/wa\.me\/6281234567890\?text=/)
  assert.equal(noWa.contact.whatsappVisitUrl, null)
})

test('toPublicAdmission finalizes copy like the page renders it', () => {
  const out = toPublicAdmission(home.admission, site, home)
  const json = JSON.stringify(out)
  assert.ok(!json.includes('{site}'), 'no unresolved {site} tokens')
  assert.ok(!/\*/.test(json), 'no raw emphasis markers')
  assert.equal(out.contact.hours, site.hours)
  assert.equal(out.contact.mapsUrl, site.mapsUrl)
})
