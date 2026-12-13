// Unit tests for src/lib/admin/csv.ts — run with: node --test src/lib/admin/csv.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'

import { CSV_BOM, csvField, csvFileName, toCsv } from './csv.ts'

test('csvField leaves plain values untouched and nulls empty', () => {
  assert.equal(csvField('Budi'), 'Budi')
  assert.equal(csvField(42), '42')
  assert.equal(csvField(null), '')
  assert.equal(csvField(undefined), '')
})

test('csvField quotes commas, quotes, CR and LF, doubling inner quotes', () => {
  assert.equal(csvField('Santoso, Budi'), '"Santoso, Budi"')
  assert.equal(csvField('Anak "Kecil"'), '"Anak ""Kecil"""')
  assert.equal(csvField('baris1\nbaris2'), '"baris1\nbaris2"')
  assert.equal(csvField('a\rb'), '"a\rb"')
})

test('toCsv prefixes the UTF-8 BOM and terminates every line with CRLF', () => {
  const csv = toCsv(['Nama', 'Kota'], [['Budi', 'Jakarta']])
  assert.equal(csv.charCodeAt(0), 0xfeff)
  assert.equal(CSV_BOM, '\uFEFF')
  assert.ok(csv.includes('\r\n'))
  assert.ok(csv.endsWith('\r\n'))
  assert.ok(!/(?<!\r)\n/.test(csv), 'no bare LF — every newline is CRLF')
})

test('toCsv escapes a full row of tricky Indonesian values', () => {
  const csv = toCsv(
    ['Nama', 'Catatan'],
    [['Ayu "Ceria", S.Pd', 'Lihat:\n1) A\n2) B']],
  )
  const [header, row] = csv.slice(1).split('\r\n')
  assert.equal(header, 'Nama,Catatan')
  assert.equal(row, '"Ayu ""Ceria"", S.Pd","Lihat:\n1) A\n2) B"')
})

test('csvFileName embeds the export date for traceability', () => {
  assert.equal(csvFileName('registrations', new Date(2026, 11, 13)), 'registrations-2026-12-13.csv')
  assert.equal(csvFileName('inquiries', new Date(2026, 0, 5)), 'inquiries-2026-01-05.csv')
})
