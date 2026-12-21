// Unit tests for src/lib/staff/report-utils.ts — run with:
//   node --test src/lib/staff/report-utils.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  periodSuggestions,
  validateAspects,
  validatePeriod,
  validateReportNotes,
} from './report-utils.ts'

test('period is required and normalized', () => {
  assert.equal(validatePeriod('').ok, false)
  assert.equal(validatePeriod('   ').ok, false)
  const r = validatePeriod('  Semester   Ganjil   2025/2026  ')
  assert.equal(r.ok, true)
  assert.equal(r.value, 'Semester Ganjil 2025/2026')
})

test('period rejects overlong labels', () => {
  assert.equal(validatePeriod('x'.repeat(60)).ok, true)
  assert.equal(validatePeriod('x'.repeat(61)).ok, false)
})

test('period suggestions pair with the academic year', () => {
  const s = periodSuggestions('2025/2026')
  assert.deepEqual(s, [
    'Tengah Semester Ganjil 2025/2026',
    'Semester Ganjil 2025/2026',
    'Tengah Semester Genap 2025/2026',
    'Semester Genap 2025/2026',
  ])
  assert.equal(periodSuggestions(null).length, 4)
  assert.equal(periodSuggestions('  ').length, 4)
})

test('aspects require at least one non-empty aspect', () => {
  const r = validateAspects({ aspect_MOTORIK: '', aspect_BAHASA: '  ' })
  assert.equal(r.ok, false)
})

test('aspects collect known keys, drop empties, ignore unknowns', () => {
  const r = validateAspects({
    aspect_MOTORIK: '  Sudah lompat satu kaki  ',
    aspect_KOGNITIF: 'Mengenal pola',
    aspect_UNKNOWN: 'dropped',
    other: 'dropped too',
  })
  assert.equal(r.ok, true)
  assert.deepEqual(r.value, {
    MOTORIK: 'Sudah lompat satu kaki',
    KOGNITIF: 'Mengenal pola',
  })
})

test('aspects reject overlong text', () => {
  const r = validateAspects({ aspect_SOSIAL: 'x'.repeat(2001) })
  assert.equal(r.ok, false)
})

test('notes are optional but bounded', () => {
  assert.deepEqual(validateReportNotes('   '), { ok: true, value: null, error: null })
  assert.deepEqual(validateReportNotes('  baik  '), { ok: true, value: 'baik', error: null })
  assert.equal(validateReportNotes('x'.repeat(2001)).ok, false)
})
