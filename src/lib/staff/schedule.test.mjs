// Unit tests for src/lib/staff/schedule.ts — run with: node --test src/lib/staff/schedule.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildWeekGrid,
  findScheduleConflict,
  formatScheduleRange,
  isScheduleDay,
  isScheduleTime,
  shortTime,
  sortSchedules,
} from './schedule.ts'

const entry = (over) => ({
  id: over.id ?? 'e1',
  staff_id: over.staff_id ?? 'guru-a',
  rombel_id: over.rombel_id ?? 'rombel-1',
  day_of_week: over.day_of_week ?? 1,
  start_time: over.start_time ?? '08:00:00',
  end_time: over.end_time ?? '09:00:00',
  subject: over.subject ?? 'Calistung',
})

test('isScheduleTime accepts HH:MM and HH:MM:SS within a day', () => {
  assert.equal(isScheduleTime('07:30'), true)
  assert.equal(isScheduleTime('07:30:15'), true)
  assert.equal(isScheduleTime('24:00'), false)
  assert.equal(isScheduleTime('7:30'), false)
  assert.equal(isScheduleTime('07:60'), false)
  assert.equal(isScheduleTime('07:30:60'), false)
  assert.equal(isScheduleTime('pagi'), false)
  assert.equal(isScheduleTime(''), false)
  assert.equal(isScheduleTime(null), false)
})

test('isScheduleDay is Senin–Jumat only', () => {
  for (const d of [1, 2, 3, 4, 5]) assert.equal(isScheduleDay(d), true)
  for (const d of [0, 6, 7, -1, '1', NaN]) assert.equal(isScheduleDay(d), false)
})

test('shortTime trims the seconds PostgREST returns', () => {
  assert.equal(shortTime('08:30:00'), '08:30')
  assert.equal(shortTime('08:30'), '08:30')
  assert.equal(shortTime('bogus'), '—')
  assert.equal(shortTime(null), '—')
  assert.equal(formatScheduleRange('07:30:00', '09:00:00'), '07:30–09:00')
})

test('sortSchedules orders by day then start then end', () => {
  const rows = sortSchedules([
    entry({ id: 'c', day_of_week: 2, start_time: '09:00:00' }),
    entry({ id: 'a', day_of_week: 1, start_time: '10:00:00' }),
    entry({ id: 'b', day_of_week: 1, start_time: '08:00:00', end_time: '09:30:00' }),
    entry({ id: 'd', day_of_week: 1, start_time: '08:00:00', end_time: '09:00:00' }),
  ])
  assert.deepEqual(rows.map((r) => r.id), ['d', 'b', 'a', 'c'])
})

test('buildWeekGrid buckets entries and always yields five days', () => {
  const grid = buildWeekGrid([
    entry({ id: 'x', day_of_week: 3 }),
    entry({ id: 'y', day_of_week: 1 }),
    entry({ id: 'z', day_of_week: 6 }), // out of school week — dropped
  ])
  assert.deepEqual([...grid.keys()], [1, 2, 3, 4, 5])
  assert.deepEqual(grid.get(1).map((r) => r.id), ['y'])
  assert.deepEqual(grid.get(3).map((r) => r.id), ['x'])
  assert.equal(grid.get(5).length, 0)
})

test('findScheduleConflict flags staff and rombel overlap, ignores touch and self', () => {
  const existing = [
    entry({ id: 'e1', staff_id: 'guru-a', rombel_id: 'r1', day_of_week: 1, start_time: '08:00:00', end_time: '09:00:00' }),
    entry({ id: 'e2', staff_id: 'guru-b', rombel_id: 'r2', day_of_week: 1, start_time: '09:00:00', end_time: '10:00:00' }),
  ]
  const base = { staff_id: 'guru-c', rombel_id: 'r3', day_of_week: 1, start_time: '10:00:00', end_time: '11:00:00' }
  assert.equal(findScheduleConflict(existing, base), null)

  // same guru, overlapping time on the same day → staff conflict
  assert.deepEqual(
    findScheduleConflict(existing, { ...base, staff_id: 'guru-a', start_time: '08:30:00', end_time: '09:30:00' }),
    { id: 'e1', kind: 'staff' }
  )
  // same rombel, overlapping time → rombel conflict
  assert.deepEqual(
    findScheduleConflict(existing, { ...base, rombel_id: 'r1', start_time: '08:59:00', end_time: '09:30:00' }),
    { id: 'e1', kind: 'rombel' }
  )
  // back-to-back is NOT a conflict
  assert.equal(
    findScheduleConflict(existing, { ...base, staff_id: 'guru-a', rombel_id: 'r1', start_time: '09:00:00', end_time: '10:00:00' }),
    null
  )
  // different day never conflicts
  assert.equal(
    findScheduleConflict(existing, { ...base, staff_id: 'guru-a', rombel_id: 'r1', day_of_week: 2, start_time: '08:30:00', end_time: '09:30:00' }),
    null
  )
  // editing e1 into itself is fine
  assert.equal(
    findScheduleConflict(existing, { staff_id: 'guru-a', rombel_id: 'r1', day_of_week: 1, start_time: '08:00:00', end_time: '09:00:00' }, 'e1'),
    null
  )
})
