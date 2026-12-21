// Unit tests for the /legalitas helpers (src/lib/legal.ts) and the
// legalDocument Sanity schema. Guarantees under test: untitled docs never
// render, the Studio-only provenance flag is stripped from the public
// shape, registry-only docs fall back to a generated ringkasan PDF rather
// than a fake download, and date/filename formatting stays stable.
// Run: npm test
import test from 'node:test'
import assert from 'node:assert/strict'

import '../testing/register-hooks.mjs'

const { legalDocument } = await import('../../sanity/schemas/legalDocument.ts')
const {
  resolveLegalDocuments,
  formatLegalDate,
  ringkasanFileName,
} = await import('./legal.ts')

const doc = (over = {}) => ({
  _id: 'legalDocument-x',
  title: 'SK Pendirian',
  ...over,
})

test('resolveLegalDocuments keeps titled docs and flattens the file asset', () => {
  const docs = resolveLegalDocuments([
    doc({
      _id: 'legalDocument-sk',
      documentNumber: '421.1/1179.2-Disdik/2021',
      issuer: 'Dinas Pendidikan',
      issuedDate: '2021-04-15',
      file: {
        asset: {
          url: 'https://cdn.sanity.io/files/p/d/sk.pdf',
          originalFilename: 'sk-pendirian.pdf',
        },
      },
    }),
  ])
  assert.equal(docs.length, 1)
  assert.equal(docs[0].fileUrl, 'https://cdn.sanity.io/files/p/d/sk.pdf')
  assert.equal(docs[0].fileName, 'sk-pendirian.pdf')
  assert.equal(docs[0].issuedDate, '2021-04-15')
})

test('docs without a file resolve to fileUrl null — ringkasan fallback', () => {
  const docs = resolveLegalDocuments([doc({ summary: '  ' })])
  assert.equal(docs[0].fileUrl, null)
  assert.equal(docs[0].summary, null)
  // filename falls back to the document title for display purposes
  assert.equal(docs[0].fileName, 'SK Pendirian')
})

test('untitled documents and blank fields never reach the page', () => {
  const docs = resolveLegalDocuments([
    doc({ _id: 'a', title: '   ' }),
    doc({ _id: 'b', title: null }),
    doc({ _id: 'c' }),
  ])
  assert.equal(docs.length, 1)
  assert.equal(docs[0].id, 'c')
  // blank strings collapse to null, not empty text
  assert.equal(docs[0].documentNumber, null)
  assert.equal(docs[0].issuer, null)
})

test('provenance is a Studio-only field — never in the resolved shape', () => {
  const docs = resolveLegalDocuments([
    doc({ provenance: 'terverifikasi' }),
    doc({ _id: 'd', provenance: 'contoh' }),
  ])
  assert.equal(docs.length, 2)
  for (const d of docs) assert.ok(!('provenance' in d))
})

test('resolveLegalDocuments tolerates null/undefined input', () => {
  assert.deepEqual(resolveLegalDocuments(null), [])
  assert.deepEqual(resolveLegalDocuments(undefined), [])
  assert.deepEqual(resolveLegalDocuments([]), [])
})

test('formatLegalDate renders Indonesian long dates', () => {
  assert.equal(formatLegalDate('2021-04-15'), '15 April 2021')
  assert.equal(formatLegalDate('   '), null)
  assert.equal(formatLegalDate('bukan-tanggal'), null)
  assert.equal(formatLegalDate(null), null)
})

test('ringkasanFileName slugs titles into safe pdf names', () => {
  assert.equal(
    ringkasanFileName('SK Pendirian & Izin Operasional'),
    'ringkasan-sk-pendirian-izin-operasional.pdf'
  )
  assert.equal(ringkasanFileName('NPSN'), 'ringkasan-npsn.pdf')
  assert.equal(ringkasanFileName('!!!'), 'ringkasan-dokumen.pdf')
})

test('legalDocument schema carries file + provenance, keeps preview clean', () => {
  const field = (name) => legalDocument.fields.find((f) => f.name === name)
  assert.equal(field('file').type, 'file')
  assert.ok(field('file').options.accept.includes('.pdf'))
  assert.ok(field('provenance'), 'legalDocument must carry the provenance flag')
  assert.ok(field('title').validation, 'title is required')
  // preview selects only what the list shows — no provenance marker key
  assert.deepEqual(Object.keys(legalDocument.preview.select).sort(), [
    'subtitle',
    'title',
  ])
})
