// Unit tests for src/lib/registration-documents.ts — run with:
//   node --test src/lib/registration-documents.test.mjs
// .mjs on purpose: Node strips types from the imported .ts module, and the
// file stays out of tsconfig's src/**/*.ts project typecheck.
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  childDisplayName,
  detectDocumentMime,
  DOCUMENT_KIND_LABELS,
  DOCUMENTS_BUCKET,
  extensionForMime,
  isDocumentKind,
  isValidRegistrationNumber,
  MAX_DOCUMENT_SIZE_BYTES,
  MAX_DOCUMENTS_PER_REGISTRATION,
  normalizeIndonesianPhone,
  normalizeRegistrationNumber,
  REGISTRATION_STATUS_COPY,
  registrationStatusCopy,
  sanitizeOriginalFilename,
} from './registration-documents.ts'
import { DOCUMENT_KINDS, DOCUMENT_MIME_TYPES } from '../types/registration-documents.ts'

test('phone normalization strips to digits', () => {
  assert.equal(normalizeIndonesianPhone('081234567890'), '6281234567890')
  assert.equal(normalizeIndonesianPhone('0812 3456 7890'), '6281234567890')
  assert.equal(normalizeIndonesianPhone('(0812) 345-6789'), '628123456789')
})

test('phone normalization maps a leading 0 to country code 62', () => {
  assert.equal(normalizeIndonesianPhone('0812'), '62812')
  assert.equal(normalizeIndonesianPhone('08'), '628')
})

test('phone normalization leaves 62-prefixed and other digits untouched', () => {
  assert.equal(normalizeIndonesianPhone('+62 812-3456-7890'), '6281234567890')
  assert.equal(normalizeIndonesianPhone('6281234567890'), '6281234567890')
  assert.equal(normalizeIndonesianPhone('81234567890'), '81234567890')
})

test('phone normalization tolerates junk and empty input', () => {
  assert.equal(normalizeIndonesianPhone(''), '')
  assert.equal(normalizeIndonesianPhone('  - ( ) '), '')
})

test('registration number normalizes to trimmed uppercase', () => {
  assert.equal(normalizeRegistrationNumber('  reg-2026-abc123 '), 'REG-2026-ABC123')
  assert.equal(isValidRegistrationNumber('REG-2026-ABC123'), true)
  assert.equal(isValidRegistrationNumber('REG-2026-%'), false)
  assert.equal(isValidRegistrationNumber('x'.repeat(33)), false)
  assert.equal(isValidRegistrationNumber('ab'), false)
})

test('magic bytes detect PDF', () => {
  const pdf = new TextEncoder().encode('%PDF-1.7 rest-of-file')
  assert.equal(detectDocumentMime(pdf), 'application/pdf')
})

test('magic bytes detect JPEG', () => {
  assert.equal(detectDocumentMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00])), 'image/jpeg')
  assert.equal(detectDocumentMime(new Uint8Array([0xff, 0xd8, 0xff])), 'image/jpeg')
})

test('magic bytes detect PNG', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])
  assert.equal(detectDocumentMime(png), 'image/png')
})

test('magic bytes detect WebP only when RIFF+WEBP both present', () => {
  const webp = new TextEncoder().encode('RIFF\x00\x00\x00\x00WEBPVP8 ')
  assert.equal(detectDocumentMime(webp), 'image/webp')
  const riffOnly = new TextEncoder().encode('RIFF\x00\x00\x00\x00WAVEfmt ')
  assert.equal(detectDocumentMime(riffOnly), null)
})

test('magic bytes reject other signatures and short input', () => {
  assert.equal(detectDocumentMime(new TextEncoder().encode('GIF89a123456789')), null)
  assert.equal(detectDocumentMime(new Uint8Array([])), null)
  assert.equal(detectDocumentMime(new Uint8Array([0x25])), null)
  assert.equal(detectDocumentMime(new Uint8Array([0xff, 0xd8])), null)
})

test('extensionForMime maps every allowed type', () => {
  assert.equal(extensionForMime('application/pdf'), 'pdf')
  assert.equal(extensionForMime('image/jpeg'), 'jpg')
  assert.equal(extensionForMime('image/png'), 'png')
  assert.equal(extensionForMime('image/webp'), 'webp')
})

test('document kinds and mime lists mirror migration 05 checks', () => {
  assert.equal(isDocumentKind('akta_kelahiran'), true)
  assert.equal(isDocumentKind('lainnya'), true)
  assert.equal(isDocumentKind('pas_foto'), false)
  assert.deepEqual(Object.keys(DOCUMENT_KIND_LABELS).sort(), [...DOCUMENT_KINDS].sort())
  assert.equal(DOCUMENT_MIME_TYPES.length, 4)
  assert.equal(MAX_DOCUMENT_SIZE_BYTES, 4194304)
  assert.equal(MAX_DOCUMENTS_PER_REGISTRATION, 6)
  assert.equal(DOCUMENTS_BUCKET, 'ppdb-documents')
})

test('status copy covers all four statuses', () => {
  for (const status of ['PENDING', 'VERIFIED', 'ACCEPTED', 'REJECTED']) {
    const copy = REGISTRATION_STATUS_COPY[status]
    assert.ok(copy.label.length > 0)
    assert.ok(copy.explanation.length > 0)
  }
  assert.equal(registrationStatusCopy('PENDING').label, 'Menunggu Verifikasi')
  assert.equal(registrationStatusCopy('VERIFIED').label, 'Terverifikasi')
  assert.equal(registrationStatusCopy('ACCEPTED').label, 'Diterima')
  assert.equal(registrationStatusCopy('REJECTED').label, 'Tidak Diterima')
})

test('status copy falls back for unknown values without crashing', () => {
  const copy = registrationStatusCopy('UNKNOWN_FUTURE')
  assert.equal(copy.label, 'UNKNOWN_FUTURE')
  assert.ok(copy.explanation.length > 0)
})

test('child display name prefers nickname, else first word of full name', () => {
  assert.equal(childDisplayName('Ayu', 'Ayu Lestari Putri'), 'Ayu')
  assert.equal(childDisplayName(null, 'Ayu Lestari Putri'), 'Ayu')
  assert.equal(childDisplayName('  ', 'Ayu'), 'Ayu')
})

test('filename sanitizer strips paths, control chars and trims length', () => {
  assert.equal(sanitizeOriginalFilename('C:\\Users\\x\\akta.pdf'), 'akta.pdf')
  assert.equal(sanitizeOriginalFilename('/tmp/evil/../../../etc/passwd'), 'passwd')
  assert.equal(sanitizeOriginalFilename(''), 'dokumen')
  assert.equal(sanitizeOriginalFilename('   '), 'dokumen')
  assert.equal(sanitizeOriginalFilename('a'.repeat(300)).length, 160)
})
