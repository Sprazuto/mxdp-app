// Unit tests for src/lib/billing/submission-core.ts — run with:
//   node --test src/lib/billing/submission-core.test.mjs
// Pure-module coverage: proof MIME sniffing, storage paths, and the
// note validators that bound every parent/staff string before PostgREST.
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  detectProofMime,
  extensionForProofMime,
  isSubmissionStatus,
  MAX_PROOF_SIZE_BYTES,
  parseStaffNote,
  parseSubmissionNote,
  PAYMENT_PROOFS_BUCKET,
  proofStoragePath,
  SUBMISSION_NOTE_MAX,
  SUBMISSION_STATUS_LABELS,
  SUBMISSION_STAFF_NOTE_MAX,
} from './submission-core.ts'

// --- status enum + labels ----------------------------------------------------

test('isSubmissionStatus accepts the three decision states only', () => {
  assert.equal(isSubmissionStatus('PENDING'), true)
  assert.equal(isSubmissionStatus('APPROVED'), true)
  assert.equal(isSubmissionStatus('REJECTED'), true)
  assert.equal(isSubmissionStatus('pending'), false)
  assert.equal(isSubmissionStatus('PAID'), false)
  assert.equal(isSubmissionStatus(''), false)
})

test('every submission status has a label', () => {
  for (const s of ['PENDING', 'APPROVED', 'REJECTED']) {
    assert.ok(SUBMISSION_STATUS_LABELS[s])
  }
})

// --- detectProofMime: magic bytes only, images only ---------------------------

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00])
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
])
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])
const TEXT = new Uint8Array([0x68, 0x65, 0x6c, 0x6c, 0x6f])

test('detectProofMime accepts jpeg/png/webp bytes', () => {
  assert.equal(detectProofMime(JPEG), 'image/jpeg')
  assert.equal(detectProofMime(PNG), 'image/png')
  assert.equal(detectProofMime(WEBP), 'image/webp')
})

test('detectProofMime rejects PDF and non-image bytes', () => {
  // A "bukti foto" surface never accepts documents — ppdb-documents owns PDFs.
  assert.equal(detectProofMime(PDF), null)
  assert.equal(detectProofMime(TEXT), null)
  assert.equal(detectProofMime(new Uint8Array([])), null)
})

test('extensionForProofMime maps each accepted mime', () => {
  assert.equal(extensionForProofMime('image/jpeg'), 'jpg')
  assert.equal(extensionForProofMime('image/png'), 'png')
  assert.equal(extensionForProofMime('image/webp'), 'webp')
})

// --- storage path ------------------------------------------------------------

test('proofStoragePath builds <invoice>/<submission>.<ext>', () => {
  assert.equal(
    proofStoragePath('inv-1', 'sub-2', 'image/png'),
    'inv-1/sub-2.png'
  )
})

test('bucket name and size cap mirror migration 18', () => {
  assert.equal(PAYMENT_PROOFS_BUCKET, 'payment-proofs')
  assert.equal(MAX_PROOF_SIZE_BYTES, 4 * 1024 * 1024)
})

// --- parseSubmissionNote ------------------------------------------------------

test('parseSubmissionNote trims and nulls empty input', () => {
  assert.deepEqual(parseSubmissionNote('  transfer BCA  '), {
    ok: true,
    value: 'transfer BCA',
  })
  assert.deepEqual(parseSubmissionNote('   '), { ok: true, value: null })
  assert.deepEqual(parseSubmissionNote(null), { ok: true, value: null })
  assert.deepEqual(parseSubmissionNote(undefined), { ok: true, value: null })
})

test('parseSubmissionNote refuses overlong notes', () => {
  const tooLong = 'x'.repeat(SUBMISSION_NOTE_MAX + 1)
  const result = parseSubmissionNote(tooLong)
  assert.equal(result.ok, false)
  assert.equal(parseSubmissionNote('x'.repeat(SUBMISSION_NOTE_MAX)).ok, true)
})

// --- parseStaffNote -----------------------------------------------------------

test('parseStaffNote is optional on APPROVED, required on REJECTED', () => {
  assert.deepEqual(parseStaffNote('', 'APPROVED'), { ok: true, value: null })
  assert.deepEqual(parseStaffNote('sesuai bukti', 'APPROVED'), {
    ok: true,
    value: 'sesuai bukti',
  })
  assert.equal(parseStaffNote('', 'REJECTED').ok, false)
  assert.equal(parseStaffNote('   ', 'REJECTED').ok, false)
  assert.deepEqual(parseStaffNote('bukti tidak terbaca', 'REJECTED'), {
    ok: true,
    value: 'bukti tidak terbaca',
  })
})

test('parseStaffNote enforces the 1000-char bound', () => {
  const tooLong = 'x'.repeat(SUBMISSION_STAFF_NOTE_MAX + 1)
  assert.equal(parseStaffNote(tooLong, 'APPROVED').ok, false)
  assert.equal(
    parseStaffNote('x'.repeat(SUBMISSION_STAFF_NOTE_MAX), 'REJECTED').ok,
    true
  )
})
