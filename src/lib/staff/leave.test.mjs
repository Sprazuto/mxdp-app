// Unit tests for src/lib/staff/leave.ts — run with:
//   node --test src/lib/staff/leave.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  countLeaveWeekdays,
  leaveRangeDays,
  parseDecisionNotes,
  parseLeaveInput,
  safeAttachmentHref,
} from './leave.ts'

const ok = (v) => ({ ok: true, value: v })

test('kind must be CUTI/IZIN/SAKIT (case-insensitive)', () => {
  for (const kind of ['cuti', 'IZIN', 'Sakit']) {
    const r = parseLeaveInput({
      kind,
      startDate: '2026-01-05',
      endDate: '2026-01-06',
      reason: 'Keperluan keluarga',
      attachmentUrl: '',
    })
    assert.equal(r.ok, true, kind)
  }
  for (const bad of ['', 'HADIR', 'ALPA', 'libur', 'CUTI2']) {
    const r = parseLeaveInput({
      kind: bad,
      startDate: '2026-01-05',
      endDate: '2026-01-05',
      reason: 'x',
      attachmentUrl: '',
    })
    assert.equal(r.ok, false, bad)
  }
})

test('dates must be real, ordered, and within the 62-day cap', () => {
  const base = { kind: 'IZIN', reason: 'x', attachmentUrl: '' }
  assert.equal(
    parseLeaveInput({ ...base, startDate: '2026-02-30', endDate: '2026-03-01' }).ok,
    false
  )
  assert.equal(
    parseLeaveInput({ ...base, startDate: '2026-01-10', endDate: '2026-01-05' }).ok,
    false
  )
  assert.equal(
    parseLeaveInput({ ...base, startDate: '2026-01-01', endDate: '2026-03-03' }).ok,
    true // 62 days — the cap boundary
  )
  assert.equal(
    parseLeaveInput({ ...base, startDate: '2026-01-01', endDate: '2026-03-04' }).ok,
    false // 63 days — over
  )
})

test('reason is required and capped at 2000 chars', () => {
  const base = { kind: 'CUTI', startDate: '2026-01-05', endDate: '2026-01-06', attachmentUrl: '' }
  assert.equal(parseLeaveInput({ ...base, reason: '   ' }).ok, false)
  assert.equal(parseLeaveInput({ ...base, reason: 'a'.repeat(2000) }).ok, true)
  assert.equal(parseLeaveInput({ ...base, reason: 'a'.repeat(2001) }).ok, false)
})

test('attachment accepts https links and /paths, rejects scriptables', () => {
  const base = { kind: 'SAKIT', startDate: '2026-01-05', endDate: '2026-01-05', reason: 'x' }
  for (const good of ['', 'https://example.com/surat.pdf', '/storage/v1/object/docs/surat.pdf']) {
    const r = parseLeaveInput({ ...base, attachmentUrl: good })
    assert.equal(r.ok, true, good)
    assert.equal(r.value.attachment_url, good || null)
  }
  for (const bad of [
    'javascript:alert(1)',
    'data:text/html,x',
    'http://insecure.example/f.pdf',
    'ftp://x/y',
    'surat dokter.pdf',
  ]) {
    assert.equal(parseLeaveInput({ ...base, attachmentUrl: bad }).ok, false, bad)
  }
})

test('safeAttachmentHref mirrors the stored-value allowlist', () => {
  assert.equal(safeAttachmentHref(null), null)
  assert.equal(safeAttachmentHref('javascript:alert(1)'), null)
  assert.equal(safeAttachmentHref('https://example.com/a.pdf'), 'https://example.com/a.pdf')
  assert.equal(safeAttachmentHref('/docs/a.pdf'), '/docs/a.pdf')
})

test('countLeaveWeekdays counts Mon–Fri inside the inclusive range', () => {
  // 2026-01-05 is a Monday; 01-11 is a Sunday
  assert.equal(countLeaveWeekdays('2026-01-05', '2026-01-11'), 5)
  assert.equal(countLeaveWeekdays('2026-01-05', '2026-01-05'), 1)
  assert.equal(countLeaveWeekdays('2026-01-10', '2026-01-11'), 0) // Sat+Sun only
  assert.equal(countLeaveWeekdays('2026-01-05', '2026-01-04'), 0) // reversed
  assert.equal(countLeaveWeekdays('nope', '2026-01-05'), 0)
})

test('leaveRangeDays is the inclusive calendar span', () => {
  assert.equal(leaveRangeDays('2026-01-05', '2026-01-05'), 1)
  assert.equal(leaveRangeDays('2026-01-05', '2026-01-11'), 7)
  assert.equal(leaveRangeDays('bad', '2026-01-05'), 0)
})

test('parseDecisionNotes trims, empties to null, caps at 1000', () => {
  assert.deepEqual(parseDecisionNotes('  '), ok(null))
  assert.deepEqual(parseDecisionNotes('  ok  '), ok('ok'))
  assert.equal(parseDecisionNotes('a'.repeat(1001)).ok, false)
})
