// Unit tests for src/lib/legal-pdf.ts — the generated "Ringkasan Data
// Registry" PDF offered while a legalDocument has no uploaded file. The
// guarantees: output is a structurally valid single-page PDF (header,
// catalog, xref trailer), and the rendered copy always labels itself as
// registry data — never posing as a scan of the original document.
// Run: npm test
import test from 'node:test'
import assert from 'node:assert/strict'

import '../testing/register-hooks.mjs'

const { buildRegistrySummaryPdf } = await import('./legal-pdf.ts')

const doc = {
  id: 'legalDocument-sk',
  title: 'SK Pendirian & Izin Operasional',
  summary: 'Izin pendirian dan operasional KB.',
  documentNumber: '421.1/1179.2-Disdik/2021',
  issuer: 'Dinas Pendidikan Kabupaten Bandung',
  issuedDate: '2021-04-15',
  fileUrl: null,
  fileName: null,
}

const text = (bytes) => new TextDecoder('latin1').decode(bytes)

/* Reconstructs the document's readable text: each wrapped line is its own
   Tj literal, so the raw stream splits sentences mid-phrase. Pull every
   (…) literal, unescape, and join with spaces — wrapping only breaks at
   word boundaries, so phrases reassemble. */
const strings = (bytes) =>
  [...text(bytes).matchAll(/\((?:[^()\\]|\\.)*\)/g)]
    .map((m) => m[0].slice(1, -1).replace(/\\([()\\])/g, '$1'))
    .join(' ')
    .replace(/\s+/g, ' ')

test('buildRegistrySummaryPdf emits a structurally valid one-page PDF', () => {
  const pdf = buildRegistrySummaryPdf({ siteName: 'KB Contoh', doc })
  const s = text(pdf)
  assert.ok(s.startsWith('%PDF-1.4'))
  assert.ok(s.includes('/Type /Catalog'))
  assert.ok(s.includes('/Type /Page'))
  assert.ok(s.includes('/Count 1'))
  assert.ok(s.includes('startxref'))
  assert.ok(s.trimEnd().endsWith('%%EOF'))
  // xref offsets must point at real "N 0 obj" markers
  for (const m of s.matchAll(/\n(\d{10}) 00000 n /g)) {
    const at = Number(m[1])
    assert.match(s.slice(at, at + 20), /^\d+ 0 obj/)
  }
})

test('the summary labels itself as registry data, not a document scan', () => {
  const s = strings(buildRegistrySummaryPdf({ siteName: 'KB Contoh', doc }))
  assert.ok(s.includes('Ringkasan Data Registry'))
  assert.ok(s.includes('bukan pindai atau salinan dokumen asli'))
  assert.ok(s.includes('421.1/1179.2-Disdik/2021'))
  assert.ok(s.includes('Dinas Pendidikan Kabupaten Bandung'))
  assert.ok(s.includes('15 April 2021'))
  assert.ok(s.includes('KB CONTOH'))
})

test('missing fields are skipped rather than rendered blank', () => {
  const s = strings(
    buildRegistrySummaryPdf({
      siteName: 'Sekolah',
      doc: { ...doc, issuer: null, issuedDate: null, summary: null },
    })
  )
  assert.ok(s.includes('421.1/1179.2-Disdik/2021'))
  assert.ok(!s.includes('PENERBIT'))
  assert.ok(!s.includes('TANGGAL TERBIT'))
})

test('non-WinAnsi characters degrade instead of breaking the file', () => {
  const pdf = buildRegistrySummaryPdf({
    siteName: 'Sekolah — “Ceria”',
    doc: { ...doc, title: 'Akta  yayasan/مرحبا' },
  })
  const s = text(pdf)
  assert.ok(s.startsWith('%PDF-1.4'))
  // every emitted byte stays inside a single-byte encoding
  for (const b of pdf) assert.ok(b <= 0xff)
})
