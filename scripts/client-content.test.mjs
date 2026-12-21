import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildMutations,
  buildPlan,
  deepEqual,
  emptyManifest,
  fileFromDocs,
  findSecretPattern,
  liveFields,
  manifestIds,
  markUnverified,
  markVerified,
  parseContentFile,
  parseManifest,
  validateContentFile,
} from './client-content.mjs'

// ---------------------------------------------------------------------------
// deepEqual
// ---------------------------------------------------------------------------

test('deepEqual: primitif, array, objek nested', () => {
  assert.ok(deepEqual(1, 1))
  assert.ok(deepEqual('a', 'a'))
  assert.ok(deepEqual({ a: 1, b: [1, { c: 'x' }] }, { b: [1, { c: 'x' }], a: 1 }))
  assert.ok(!deepEqual({ a: 1 }, { a: 2 }))
  assert.ok(!deepEqual([1, 2], [2, 1]))
  assert.ok(!deepEqual({ a: 1 }, { a: 1, b: 2 }))
  assert.ok(!deepEqual(null, {}))
  assert.ok(deepEqual(undefined, undefined))
  assert.ok(!deepEqual(undefined, null))
})

// ---------------------------------------------------------------------------
// findSecretPattern — file konten menolak pola kredensial.
// ---------------------------------------------------------------------------

test('findSecretPattern: menemukan token di kedalaman mana pun', () => {
  assert.equal(findSecretPattern({ a: 'teks biasa' }), null)
  assert.equal(findSecretPattern({ a: { b: ['ok', 'sbp_' + 'a'.repeat(30)] } }), 'a.b[1]')
  assert.equal(findSecretPattern({ seo: { defaultTitle: 'eyJabcdefghijk.mnopqrstuvw.xyz-123_456' } }), 'seo.defaultTitle')
  assert.equal(findSecretPattern('sk' + 'B'.repeat(30)), '')
  assert.equal(findSecretPattern({ note: 're_' + 'k'.repeat(10) }), 'note')
})

// ---------------------------------------------------------------------------
// validateContentFile
// ---------------------------------------------------------------------------

const validDoc = {
  _id: 'siteSettings',
  _type: 'siteSettings',
  provenance: 'demo',
  fields: { siteName: 'Sekolah Contoh' },
}

const validFile = {
  client: 'sekolah-contoh',
  target: { projectId: 'abc123', dataset: 'production' },
  documents: [validDoc],
}

test('validateContentFile: file valid lolos', () => {
  const { errors, file } = validateContentFile(validFile)
  assert.deepEqual(errors, [])
  assert.ok(file)
})

test('validateContentFile: menolak target hilang/salah, tipe liar, id draft, field sistem, secret', () => {
  const noTarget = validateContentFile({ documents: [validDoc] })
  assert.ok(noTarget.errors.some((e) => e.includes('target')))

  const badType = validateContentFile({
    ...validFile,
    documents: [{ ...validDoc, _type: 'innards' }],
  })
  assert.ok(badType.errors.some((e) => e.includes('bukan tipe terkelola')))

  const draft = validateContentFile({
    ...validFile,
    documents: [{ ...validDoc, _id: 'drafts.siteSettings' }],
  })
  assert.ok(draft.errors.some((e) => e.includes('draft')))

  const sysField = validateContentFile({
    ...validFile,
    documents: [{ ...validDoc, fields: { siteName: 'x', _rev: 'abc' } }],
  })
  assert.ok(sysField.errors.some((e) => e.includes('dilarang')))

  const secret = validateContentFile({
    ...validFile,
    documents: [{ ...validDoc, fields: { siteName: 'sk' + 'Z'.repeat(30) } }],
  })
  assert.ok(secret.errors.some((e) => e.includes('kredensial')))

  const dup = validateContentFile({ ...validFile, documents: [validDoc, validDoc] })
  assert.ok(dup.errors.some((e) => e.includes('duplikat')))

  const badProv = validateContentFile({
    ...validFile,
    documents: [{ ...validDoc, provenance: 'resmi' }],
  })
  assert.ok(badProv.errors.some((e) => e.includes('provenance')))
})

test('validateContentFile: unset harus array string field non-sistem', () => {
  const ok = validateContentFile({
    ...validFile,
    documents: [{ ...validDoc, unset: ['operatingHours'] }],
  })
  assert.deepEqual(ok.errors, [])
  const bad = validateContentFile({
    ...validFile,
    documents: [{ ...validDoc, unset: ['_rev'] }],
  })
  assert.ok(bad.errors.some((e) => e.includes('unset')))
})

test('parseContentFile: JSON rusak dilaporkan, bukan dilempar', () => {
  const { errors } = parseContentFile('{bukan json')
  assert.equal(errors.length, 1)
  assert.ok(errors[0].includes('JSON'))
})

// ---------------------------------------------------------------------------
// Manifest
// ---------------------------------------------------------------------------

test('manifest: parse, mark, unmark, ids', () => {
  const { errors, manifest } = parseManifest(
    JSON.stringify({ client: 'x', documents: { siteSettings: { note: 'cek owner' } } })
  )
  assert.deepEqual(errors, [])
  assert.ok(manifestIds(manifest).has('siteSettings'))

  markVerified(manifest, 'homePage', 'dicek 2026-12-21')
  assert.ok(manifestIds(manifest).has('homePage'))
  assert.ok(manifest.documents.homePage.verifiedAt)
  markUnverified(manifest, 'homePage')
  assert.ok(!manifestIds(manifest).has('homePage'))

  const bad = parseManifest('{"documents": ["siteSettings"]}')
  assert.ok(bad.errors.length > 0)

  const empty = emptyManifest('klien-a')
  assert.equal(empty.client, 'klien-a')
  assert.deepEqual(empty.documents, {})
})

// ---------------------------------------------------------------------------
// buildPlan — guard verified, diff, idempotensi
// ---------------------------------------------------------------------------

const liveMap = (docs) => new Map(docs.map((d) => [d._id, liveFields(d)]))

test('buildPlan: create saat live tidak ada', () => {
  const { ops, counts } = buildPlan([validDoc], liveMap([]), new Set())
  assert.equal(ops[0].action, 'create')
  assert.equal(counts.create, 1)
})

test('buildPlan: noop saat identik (idempoten)', () => {
  const live = liveMap([{ _id: 'siteSettings', _type: 'siteSettings', siteName: 'Sekolah Contoh', _rev: 'r1' }])
  const { ops } = buildPlan([validDoc], live, new Set())
  assert.equal(ops[0].action, 'noop')
})

test('buildPlan: update mencatat field berubah + unset efektif', () => {
  const live = liveMap([
    { _id: 'siteSettings', _type: 'siteSettings', siteName: 'Lama', operatingHours: 'Senin' },
  ])
  const doc = { ...validDoc, fields: { siteName: 'Baru' }, unset: ['operatingHours', 'tidakAda'] }
  const { ops } = buildPlan([doc], live, new Set())
  assert.equal(ops[0].action, 'update')
  assert.deepEqual(ops[0].changedKeys, ['siteName'])
  assert.deepEqual(ops[0].unsetKeys, ['operatingHours']) // 'tidakAda' disaring
})

test('buildPlan: dokumen verified di manifest menolak provenance non-verified', () => {
  const live = liveMap([{ _id: 'siteSettings', _type: 'siteSettings', siteName: 'Asli' }])
  const verified = new Set(['siteSettings'])
  const { ops, counts } = buildPlan([validDoc], live, verified)
  assert.equal(ops[0].action, 'blocked')
  assert.equal(counts.blocked, 1)

  // provenance "verified" boleh melanjut (update terverifikasi→terverifikasi)
  const verifiedDoc = { ...validDoc, provenance: 'verified', fields: { siteName: 'Asli v2' } }
  const { ops: ops2 } = buildPlan([verifiedDoc], live, verified)
  assert.equal(ops2[0].action, 'update')
  assert.equal(ops2[0].verifiedOverwrite, true)
})

test('buildPlan: Skenario dummy→nyata — apply demo, tandai verified, apply demo kedua DIBLOKIR', () => {
  // 1. Dataset kosong → file demo boleh masuk.
  const verified = new Set()
  const live = liveMap([])
  const plan1 = buildPlan([validDoc], live, verified)
  assert.equal(plan1.counts.create, 1)

  // 2. Data nyata menggantikan (provenance verified) → id masuk manifest.
  const realDoc = { ...validDoc, provenance: 'verified', fields: { siteName: 'KB Asli' } }
  const afterReal = liveMap([{ _id: 'siteSettings', _type: 'siteSettings', siteName: 'KB Asli' }])
  const plan2 = buildPlan([realDoc], afterReal, verified)
  assert.equal(plan2.ops[0].action, 'noop') // live sudah sama → idempoten
  markVerified({ documents: verifiedObj(verified) }, 'siteSettings')
  verified.add('siteSettings')

  // 3. File demo lama di-apply ulang → BLOCKED, data nyata aman.
  const plan3 = buildPlan([validDoc], afterReal, verified)
  assert.equal(plan3.ops[0].action, 'blocked')
})

function verifiedObj(set) {
  return Object.fromEntries([...set].map((id) => [id, {}]))
}

test('buildPlan: dokumen live di luar file tidak pernah dihapus (keep)', () => {
  // File hanya menyebut siteSettings; program live lain tetap keep —
  // tidak ada op delete yang pernah dihasilkan buildPlan.
  const live = liveMap([
    { _id: 'siteSettings', _type: 'siteSettings', siteName: 'Sekolah Contoh' },
    { _id: 'program-1', _type: 'program', title: 'Program Asli' },
  ])
  const { ops } = buildPlan([validDoc], live, new Set())
  assert.ok(ops.every((o) => o.action !== 'delete'))
  assert.equal(ops.length, 1)
})

// ---------------------------------------------------------------------------
// buildMutations — patch SET/UNSET, createOrReplace
// ---------------------------------------------------------------------------

test('buildMutations: create → createOrReplace; update → patch set+unset', () => {
  const ops = [
    { action: 'create', _id: 'd1', _type: 'program', fields: { title: 'X' } },
    { action: 'update', _id: 'd2', _type: 'siteSettings', fields: { siteName: 'Y' }, unsetKeys: ['old'] },
    { action: 'noop', _id: 'd3', _type: 'program' },
    { action: 'blocked', _id: 'd4', _type: 'program' },
  ]
  const muts = buildMutations(ops)
  assert.equal(muts.length, 2)
  assert.deepEqual(muts[0], { createOrReplace: { _id: 'd1', _type: 'program', title: 'X' } })
  assert.deepEqual(muts[1], { patch: { id: 'd2', set: { siteName: 'Y' }, unset: ['old'] } })
})

// ---------------------------------------------------------------------------
// liveFields + fileFromDocs — export/backup round-trip
// ---------------------------------------------------------------------------

test('liveFields: strip _id/_type/_rev/_createdAt/_updatedAt', () => {
  const doc = { _id: 'x', _type: 'program', _rev: 'r', _createdAt: 't1', _updatedAt: 't2', title: 'P' }
  assert.deepEqual(liveFields(doc), { title: 'P' })
})

test('fileFromDocs: backup adalah file konten valid → restore = apply', () => {
  const docs = [
    { _id: 'siteSettings', _type: 'siteSettings', _rev: 'r', siteName: 'KB Asli' },
    { _id: 'program-contoh', _type: 'program', title: 'Kelompok Bermain (Contoh)', slug: { current: 'contoh-kb' } },
    { _id: 'program-x', _type: 'program', title: 'Program Belum Ditandai' },
  ]
  const file = fileFromDocs({
    client: 'klien-a',
    target: { projectId: 'p1', dataset: 'production' },
    docs,
    verifiedIds: new Set(['siteSettings']),
  })
  const { errors } = validateContentFile(file)
  assert.deepEqual(errors, [])
  const byId = Object.fromEntries(file.documents.map((d) => [d._id, d.provenance]))
  assert.equal(byId['siteSettings'], 'verified')
  assert.equal(byId['program-contoh'], 'demo') // marker "Contoh" di title
  assert.equal(byId['program-x'], 'unmarked')
})

// ---------------------------------------------------------------------------
// Regresi guard: apply tidak pernah jalan tanpa lolos validasi + target.
// (Level fungsi — guardTarget diuji lewat kontrak guard di cmdApply.)
// ---------------------------------------------------------------------------

test('regresi: file tanpa target valid tidak pernah menghasilkan plan', () => {
  const { errors } = validateContentFile({ documents: [validDoc] })
  assert.ok(errors.length > 0)
})
