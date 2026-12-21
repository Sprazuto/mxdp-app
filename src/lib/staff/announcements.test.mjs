// Unit tests for src/lib/staff/announcements.ts — run with:
//   node --test src/lib/staff/announcements.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  announcementIsLive,
  announcementPhase,
  formatDateTimeWib,
  parseLocalDateTimeWib,
  sortAnnouncements,
  toLocalInputWib,
} from './announcements.ts'

const NOW = new Date('2026-12-21T03:00:00Z') // 10:00 WIB

test('announcementIsLive mirrors the migration-17 read window', () => {
  const live = { pinned: false, published_at: '2026-12-21T01:00:00Z', expires_at: null }
  assert.equal(announcementIsLive(live, NOW), true)

  // scheduled — not yet published
  assert.equal(
    announcementIsLive(
      { pinned: false, published_at: '2026-12-22T00:00:00Z', expires_at: null },
      NOW
    ),
    false
  )

  // expired
  assert.equal(
    announcementIsLive(
      { pinned: false, published_at: '2026-12-01T00:00:00Z', expires_at: '2026-12-21T02:59:00Z' },
      NOW
    ),
    false
  )

  // expiry exactly at now → no longer live
  assert.equal(
    announcementIsLive(
      { pinned: false, published_at: '2026-12-01T00:00:00Z', expires_at: NOW.toISOString() },
      NOW
    ),
    false
  )

  // published exactly at now → live
  assert.equal(
    announcementIsLive(
      { pinned: false, published_at: NOW.toISOString(), expires_at: null },
      NOW
    ),
    true
  )
})

test('announcementPhase distinguishes scheduled, live, and expired', () => {
  const base = { pinned: false, expires_at: null }
  assert.equal(
    announcementPhase({ ...base, published_at: '2026-12-22T00:00:00Z' }, NOW),
    'scheduled'
  )
  assert.equal(
    announcementPhase({ ...base, published_at: '2026-12-20T00:00:00Z' }, NOW),
    'live'
  )
  assert.equal(
    announcementPhase(
      { published_at: '2026-12-01T00:00:00Z', expires_at: '2026-12-20T00:00:00Z', pinned: false },
      NOW
    ),
    'expired'
  )
})

test('sortAnnouncements puts pinned first then newest, without mutating', () => {
  const items = [
    { id: 'a', pinned: false, published_at: '2026-12-20T00:00:00Z' },
    { id: 'b', pinned: true, published_at: '2026-12-10T00:00:00Z' },
    { id: 'c', pinned: false, published_at: '2026-12-21T00:00:00Z' },
    { id: 'd', pinned: true, published_at: '2026-12-15T00:00:00Z' },
  ]
  const sorted = sortAnnouncements(items)
  assert.deepEqual(sorted.map((i) => i.id), ['d', 'b', 'c', 'a'])
  assert.deepEqual(items.map((i) => i.id), ['a', 'b', 'c', 'd'])
})

test('parseLocalDateTimeWib reads naive input as Asia/Jakarta wall time', () => {
  assert.equal(parseLocalDateTimeWib(''), null)
  assert.equal(parseLocalDateTimeWib('   '), null)
  assert.equal(parseLocalDateTimeWib('2026-12-21T08:30'), '2026-12-21T01:30:00.000Z')
  assert.equal(parseLocalDateTimeWib('2026-12-21 08:30:15'), '2026-12-21T01:30:15.000Z')
  assert.equal(parseLocalDateTimeWib('21/12/2026 08:30'), undefined)
  assert.equal(parseLocalDateTimeWib('2026-13-40T99:99'), undefined)
})

test('toLocalInputWib round-trips a stored timestamptz into the WIB field', () => {
  assert.equal(toLocalInputWib('2026-12-21T01:30:00.000Z'), '2026-12-21T08:30')
  assert.equal(toLocalInputWib(null), '')
  assert.equal(toLocalInputWib('bogus'), '')
})

test('formatDateTimeWib renders Indonesian date-time with a WIB suffix', () => {
  assert.equal(formatDateTimeWib(null), '—')
  assert.equal(formatDateTimeWib('bogus'), '—')
  const out = formatDateTimeWib('2026-12-21T01:30:00.000Z')
  assert.match(out, /21/); assert.match(out, /2026/); assert.match(out, /WIB$/)
  assert.match(out, /08[:.]30/)
})
