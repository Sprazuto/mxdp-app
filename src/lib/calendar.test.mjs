// Unit tests for src/lib/calendar.ts — run with: node --test src/lib/calendar.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  audienceLabel,
  calendarDateKey,
  calendarPhase,
  formatEventDateRange,
  isCalendarDate,
  isCalendarEventKind,
  ongoingEvents,
  upcomingEvents,
} from './calendar.ts'

test('isCalendarEventKind accepts the four kinds only', () => {
  for (const kind of ['LIBUR', 'KEGIATAN', 'UJIAN', 'LAINNYA']) {
    assert.equal(isCalendarEventKind(kind), true)
  }
  assert.equal(isCalendarEventKind('libur'), false)
  assert.equal(isCalendarEventKind('HOLIDAY'), false)
  assert.equal(isCalendarEventKind(''), false)
  assert.equal(isCalendarEventKind(null), false)
  assert.equal(isCalendarEventKind(3), false)
})

test('isCalendarDate accepts real YYYY-MM-DD dates only', () => {
  assert.equal(isCalendarDate('2026-01-01'), true)
  assert.equal(isCalendarDate('2026-02-28'), true)
  assert.equal(isCalendarDate('2026-02-30'), false)
  assert.equal(isCalendarDate('2026-13-01'), false)
  assert.equal(isCalendarDate('2026-1-1'), false)
  assert.equal(isCalendarDate('2026/01/01'), false)
  assert.equal(isCalendarDate('17 Agu 2026'), false)
  assert.equal(isCalendarDate(''), false)
  assert.equal(isCalendarDate(null), false)
})

test('calendarDateKey produces a sortable ISO key', () => {
  assert.equal(calendarDateKey(new Date(2026, 0, 5)), '2026-01-05')
  assert.equal(calendarDateKey(new Date(2026, 11, 31)), '2026-12-31')
})

test('calendarPhase buckets an inclusive range around today', () => {
  const ev = { start_date: '2026-03-16', end_date: '2026-03-27' }
  assert.equal(calendarPhase(ev, '2026-03-15'), 'upcoming')
  assert.equal(calendarPhase(ev, '2026-03-16'), 'ongoing')
  assert.equal(calendarPhase(ev, '2026-03-27'), 'ongoing')
  assert.equal(calendarPhase(ev, '2026-03-28'), 'past')
})

test('upcomingEvents drops finished entries and sorts soonest first', () => {
  const items = [
    { start_date: '2026-05-01', end_date: '2026-05-01' },
    { start_date: '2026-01-01', end_date: '2026-01-01' }, // past
    { start_date: '2026-03-16', end_date: '2026-03-27' },
    { start_date: '2026-03-16', end_date: '2026-03-16' },
  ]
  const out = upcomingEvents(items, '2026-02-01')
  assert.deepEqual(
    out.map((e) => `${e.start_date}→${e.end_date}`),
    ['2026-03-16→2026-03-16', '2026-03-16→2026-03-27', '2026-05-01→2026-05-01']
  )
})

test('ongoingEvents keeps only entries whose window covers today', () => {
  const items = [
    { start_date: '2026-03-16', end_date: '2026-03-27' },
    { start_date: '2026-05-01', end_date: '2026-05-01' },
  ]
  assert.equal(ongoingEvents(items, '2026-03-20').length, 1)
  assert.equal(ongoingEvents(items, '2026-04-01').length, 0)
})

test('formatEventDateRange renders compact Indonesian ranges', () => {
  assert.equal(formatEventDateRange('2026-08-17', '2026-08-17'), '17 Agu 2026')
  assert.equal(formatEventDateRange('2026-03-09', '2026-03-13'), '9–13 Mar 2026')
  assert.equal(formatEventDateRange('2026-03-16', '2026-03-27'), '16–27 Mar 2026')
  assert.equal(formatEventDateRange('2026-06-22', '2026-07-10'), '22 Jun – 10 Jul 2026')
  assert.equal(formatEventDateRange('2026-12-21', '2027-01-03'), '21 Des 2026 – 3 Jan 2027')
  assert.equal(formatEventDateRange('2026-08-17', ''), '17 Agu 2026')
  assert.equal(formatEventDateRange('bukan-tanggal', '2026-08-17'), '—')
})

test('audienceLabel names the rombel or the whole school', () => {
  assert.equal(audienceLabel({ rombel_name: 'TK A Melati' }), 'TK A Melati')
  assert.equal(audienceLabel({ rombel_name: null }), 'Semua rombel')
})
