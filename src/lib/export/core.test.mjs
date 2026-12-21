// Unit tests for src/lib/export/core.ts — run with:
//   node --test src/lib/export/core.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  REPORT_RANGE_MAX_DAYS,
  csvDocument,
  escapeHtml,
  monthToDateRange,
  parseDateRange,
  renderPrintableReport,
} from './core.ts'

test('parseDateRange accepts a valid ordered range', () => {
  const parsed = parseDateRange('2026-12-01', '2026-12-21')
  assert.equal(parsed.ok, true)
  assert.deepEqual(parsed.value, { from: '2026-12-01', to: '2026-12-21' })
})

test('parseDateRange rejects malformed, reversed and oversized ranges', () => {
  assert.equal(parseDateRange('21-12-2026', '2026-12-31').ok, false)
  assert.equal(parseDateRange('2026-02-30', '2026-03-01').ok, false)
  assert.equal(parseDateRange('2026-12-31', '2026-12-01').ok, false)
  assert.equal(parseDateRange('2025-01-01', '2026-12-31').ok, false)
  const boundary = parseDateRange('2025-11-16', '2026-12-21')
  assert.equal(boundary.ok, true)
  const day = 86_400_000
  const from = '2026-01-01'
  const to = new Date(Date.parse(`${from}T00:00:00Z`) + (REPORT_RANGE_MAX_DAYS + 1) * day)
    .toISOString()
    .slice(0, 10)
  assert.equal(parseDateRange(from, to).ok, false)
})

test('monthToDateRange spans the first of the month through today', () => {
  assert.deepEqual(monthToDateRange('2026-12-21'), {
    from: '2026-12-01',
    to: '2026-12-21',
  })
})

test('csvDocument renders sections as separate blocks with a BOM', () => {
  const csv = csvDocument([
    { heading: 'INVOICE', headers: ['No', 'Total'], rows: [['INV-1', 100]] },
    { heading: 'PEMBAYARAN', headers: ['Tgl', 'Jumlah'], rows: [['2026-12-02', 100]] },
  ])
  assert.equal(csv.charCodeAt(0), 0xfeff)
  const text = csv.slice(1)
  assert.ok(text.startsWith('INVOICE\r\nNo,Total\r\nINV-1,100\r\n\r\nPEMBAYARAN\r\nTgl,Jumlah\r\n2026-12-02,100\r\n'))
})

test('csvDocument omits heading line when a section has none', () => {
  const csv = csvDocument([
    { headers: ['Nama', 'Hadir'], rows: [['Ayu', 3]] },
  ])
  assert.ok(csv.slice(1).startsWith('Nama,Hadir\r\nAyu,3\r\n'))
})

test('escapeHtml neutralizes markup and quotes in report data', () => {
  assert.equal(
    escapeHtml('<img src=x onerror="alert(1)"> & \'co\''),
    '&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#39;co&#39;'
  )
  assert.equal(escapeHtml(null), '')
  assert.equal(escapeHtml(42), '42')
})

test('renderPrintableReport escapes cells and carries title/subtitle', () => {
  const html = renderPrintableReport({
    title: 'Rekap <Absensi>',
    subtitle: 'Rentang 2026-12-01 s.d. 2026-12-21',
    sections: [
      {
        heading: 'SISWA',
        headers: ['Nama', 'Status'],
        rows: [['<b>Ayu</b>', 'Hadir']],
      },
    ],
    generatedAt: new Date('2026-12-21T10:00:00Z'),
  })
  assert.ok(html.includes('<h1>Rekap &lt;Absensi&gt;</h1>'))
  assert.ok(html.includes('&lt;b&gt;Ayu&lt;/b&gt;'))
  assert.ok(!html.includes('<b>Ayu</b>'))
  assert.ok(html.includes('window.print()'))
})
