import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCleanSql,
  isDummyInvoiceNumber,
  isDummyParentEmail,
  isDummyPostTitle,
  isDummyRegistrationNumber,
  sanityDocIsDummy,
  selectDummyRows,
  sqlString,
} from './dummy-data.mjs'

// ---------------------------------------------------------------------------
// Klasifier — tidak pernah boleh cocok dengan pola non-dummy.
// ---------------------------------------------------------------------------

test('isDummyRegistrationNumber: hanya prefix REG-DUMMY-', () => {
  assert.ok(isDummyRegistrationNumber('REG-DUMMY-001'))
  assert.ok(isDummyRegistrationNumber('REG-DUMMY-002'))
  assert.ok(!isDummyRegistrationNumber('REG-2026-0001'))
  assert.ok(!isDummyRegistrationNumber('REG-DUMMY')) // tanpa dash akhir = bukan pola
  assert.ok(!isDummyRegistrationNumber('reg-dummy-001'))
  assert.ok(!isDummyRegistrationNumber('XREG-DUMMY-001'))
  assert.ok(!isDummyRegistrationNumber('PPDB-2026-REG-DUMMY-001'))
  assert.ok(!isDummyRegistrationNumber(null))
  assert.ok(!isDummyRegistrationNumber(123))
})

test('isDummyInvoiceNumber: hanya prefix INV-DUMMY-', () => {
  assert.ok(isDummyInvoiceNumber('INV-DUMMY-001'))
  assert.ok(!isDummyInvoiceNumber('INV-2026-12-0007'))
  assert.ok(!isDummyInvoiceNumber('inv-dummy-001'))
  assert.ok(!isDummyInvoiceNumber('INVOICE-DUMMY-001'))
  assert.ok(!isDummyInvoiceNumber(undefined))
})

test('isDummyParentEmail: harus mulai orangtua.dummy DAN berakhir @example.com', () => {
  assert.ok(isDummyParentEmail('orangtua.dummy@example.com'))
  assert.ok(isDummyParentEmail('orangtua.dummy2@example.com'))
  assert.ok(isDummyParentEmail('orangtua.dummy.lain@example.com'))
  // penolakan
  assert.ok(!isDummyParentEmail('sprazuto23@yahoo.com'))
  assert.ok(!isDummyParentEmail('orangtua.dummy@gmail.com')) // bukan example.com
  assert.ok(!isDummyParentEmail('x.orangtua.dummy@example.com')) // tidak mulai dgn pola
  assert.ok(!isDummyParentEmail('orangtua@example.com'))
  assert.ok(!isDummyParentEmail('orangtua.dummy@example.com.evil.org'))
  assert.ok(!isDummyParentEmail('ORANGTUA.DUMMY@EXAMPLE.COM')) // case-sensitive by design
  assert.ok(!isDummyParentEmail(''))
})

test('isDummyPostTitle: substring dummy case-insensitive', () => {
  assert.ok(isDummyPostTitle('DUMMY — Contoh Kegiatan'))
  assert.ok(isDummyPostTitle('Kegiatan Dummy Kelas'))
  assert.ok(!isDummyPostTitle('Lomba 17 Agustus'))
  assert.ok(!isDummyPostTitle(''))
  assert.ok(!isDummyPostTitle(null))
})

// ---------------------------------------------------------------------------
// selectDummyRows — keamanan pemilihan baris.
// ---------------------------------------------------------------------------

const SNAP = {
  registrations: [
    { id: 'reg-dummy-1', registration_number: 'REG-DUMMY-001' },
    { id: 'reg-dummy-2', registration_number: 'REG-DUMMY-002' },
    { id: 'reg-real', registration_number: 'REG-2026-0007' },
  ],
  invoices: [
    { id: 'inv-1', invoice_number: 'INV-DUMMY-001', registration_id: 'reg-dummy-1' },
    { id: 'inv-2', invoice_number: 'INV-DUMMY-002', registration_id: 'reg-dummy-2' },
    { id: 'inv-real', invoice_number: 'INV-2026-0042', registration_id: 'reg-real' },
  ],
  payments: [
    { id: 'pay-1', invoice_id: 'inv-1' },
    { id: 'pay-2', invoice_id: 'inv-2' },
    { id: 'pay-real', invoice_id: 'inv-real' },
  ],
  posts: [
    { id: 'post-1', title: 'DUMMY — Contoh Kegiatan A' },
    { id: 'post-2', title: 'DUMMY — Contoh Kegiatan B' },
    { id: 'post-real', title: 'Lomba Kemerdekaan' },
  ],
  targets: [
    { post_id: 'post-1', registration_id: 'reg-dummy-1' },
    { post_id: 'post-2', registration_id: 'reg-dummy-2' },
    { post_id: 'post-real', registration_id: 'reg-dummy-1' }, // post asli → target ikut terhapus
    { post_id: 'post-real', registration_id: 'reg-real' },
  ],
  attendance: [
    { id: 'att-1', registration_id: 'reg-dummy-1' },
    { id: 'att-real', registration_id: 'reg-real' },
  ],
  documents: [
    { id: 'doc-1', registration_id: 'reg-dummy-1', storage_path: 'reg-dummy-1/doc-1.pdf' },
    { id: 'doc-real', registration_id: 'reg-real', storage_path: 'reg-real/doc.pdf' },
  ],
  registrationParents: [
    { registration_id: 'reg-dummy-1', parent_user_id: 'user-dummy' },
    { registration_id: 'reg-real', parent_user_id: 'user-real' },
  ],
  authUsers: [
    { id: 'user-dummy', email: 'orangtua.dummy@example.com' },
    { id: 'user-real', email: 'orangtua.asli@gmail.com' },
    { id: 'user-admin', email: 'sprazuto23@yahoo.com' },
  ],
  sanityDocs: [
    { _id: 'program-contoh-kb', title: 'Kelompok Bermain (Contoh)' },
    { _id: 'siteSettings', siteName: 'Sekolah Asli' },
  ],
}

test('selectDummyRows: memilih semua baris dummy, tak menyentuh baris asli', () => {
  const sel = selectDummyRows(SNAP)
  assert.deepEqual([...sel.registrationIds].sort(), ['reg-dummy-1', 'reg-dummy-2'])
  assert.deepEqual([...sel.invoiceIds].sort(), ['inv-1', 'inv-2'])
  assert.deepEqual([...sel.paymentIds].sort(), ['pay-1', 'pay-2'])
  assert.deepEqual([...sel.postIds].sort(), ['post-1', 'post-2'])
  assert.deepEqual([...sel.attendanceIds], ['att-1'])
  assert.deepEqual([...sel.documentIds], ['doc-1'])
  assert.deepEqual([...sel.storageObjectNames], ['reg-dummy-1/doc-1.pdf'])
  assert.deepEqual([...sel.authUserIds], ['user-dummy'])
  assert.equal(sel.registrationParentKeys.size, 1)
  assert.ok(sel.registrationParentKeys.has('reg-dummy-1|user-dummy'))
  assert.deepEqual([...sel.sanityDocIds], ['program-contoh-kb'])
  assert.equal(sel.violations.length, 0)
})

test('selectDummyRows: target post asli ke registrasi dummy ikut terhapus, post asli tetap', () => {
  const sel = selectDummyRows(SNAP)
  assert.ok(sel.targetKeys.has('post-real|reg-dummy-1'))
  assert.ok(!sel.targetKeys.has('post-real|reg-real'))
  assert.ok(!sel.postIds.has('post-real'))
})

test('selectDummyRows: invoice non-dummy pada registrasi dummy = violation', () => {
  const snap = structuredClone(SNAP)
  snap.invoices.push({ id: 'inv-bad', invoice_number: 'INV-2026-0099', registration_id: 'reg-dummy-1' })
  const sel = selectDummyRows(snap)
  assert.equal(sel.violations.length, 1)
  assert.equal(sel.violations[0].table, 'invoices')
  assert.equal(sel.violations[0].id, 'inv-bad')
})

test('selectDummyRows: post DUMMY menarget registrasi asli = violation', () => {
  const snap = structuredClone(SNAP)
  snap.targets.push({ post_id: 'post-1', registration_id: 'reg-real' })
  const sel = selectDummyRows(snap)
  assert.ok(sel.violations.some((v) => v.table === 'activity_posts' && v.id === 'post-1'))
  assert.ok(!sel.postIds.has('post-1')) // post tidak ikut terhapus
})

test('selectDummyRows: user dummy tertaut ke registrasi asli = violation', () => {
  const snap = structuredClone(SNAP)
  snap.registrationParents.push({ registration_id: 'reg-real', parent_user_id: 'user-dummy' })
  const sel = selectDummyRows(snap)
  assert.ok(sel.violations.some((v) => v.table === 'registration_parents'))
})

test('selectDummyRows: invoice INV-DUMMY pada registrasi asli = dummy-marked (dihapus), bukan violation', () => {
  const snap = structuredClone(SNAP)
  snap.invoices.push({ id: 'inv-odd', invoice_number: 'INV-DUMMY-099', registration_id: 'reg-real' })
  const sel = selectDummyRows(snap)
  assert.ok(sel.invoiceIds.has('inv-odd'))
  assert.equal(sel.violations.length, 0)
})

// ---------------------------------------------------------------------------
// sanityDocIsDummy — marker hanya di field identitas.
// ---------------------------------------------------------------------------

test('sanityDocIsDummy: menangkap marker di _id/title/label/badge/slug', () => {
  assert.ok(sanityDocIsDummy({ _id: 'program-contoh-tk-a' }))
  assert.ok(sanityDocIsDummy({ _id: 'x', title: 'TK A — (Contoh)' }))
  assert.ok(sanityDocIsDummy({ _id: 'homePage', hero: { badge: 'Contoh · KB & TK' } }))
  assert.ok(sanityDocIsDummy({ _id: 'x', sections: [{ label: 'Contoh · Tim' }] }))
  assert.ok(sanityDocIsDummy({ _id: 'x', slug: { current: 'program-dummy' } }))
})

test('sanityDocIsDummy: dokumen asli tidak terpilih', () => {
  assert.ok(!sanityDocIsDummy({ _id: 'siteSettings', siteName: 'Sekolah Ceria' }))
  assert.ok(!sanityDocIsDummy({ _id: 'program-tk-a', title: 'TK A', description: 'Program unggulan' }))
  // kata 'contoh' di body naratif saja tidak cukup — bukan field identitas
  assert.ok(!sanityDocIsDummy({ _id: 'post', title: 'Jadwal', body: 'contoh jadwal harian' }))
  assert.ok(!sanityDocIsDummy(null))
  assert.ok(!sanityDocIsDummy('program-contoh-tk-a'))
})

// ---------------------------------------------------------------------------
// SQL bersih — urutan & pendekatan ter-scope.
// ---------------------------------------------------------------------------

test('buildCleanSql: transaksi tunggal, trigger dinonaktifkan ter-scope, urutan FK benar', () => {
  const sql = buildCleanSql()
  assert.ok(sql.startsWith('BEGIN'))
  assert.ok(sql.trimEnd().endsWith('auth_users;') || sql.includes('COMMIT'))
  // tidak boleh memakai pendekataan global
  assert.ok(!sql.includes('session_replication_role'))
  // disable trigger SEBELUM delete invoice, enable SETELAHnya, sebelum COMMIT
  const disableIdx = sql.indexOf('DISABLE TRIGGER')
  const delInvIdx = sql.indexOf('DELETE FROM public.invoices')
  const enableIdx = sql.indexOf('ENABLE TRIGGER')
  const commitIdx = sql.indexOf('\nCOMMIT;') // hindari 'ON COMMIT DROP' di temp tables
  assert.ok(disableIdx > -1 && delInvIdx > disableIdx, 'disable sebelum delete')
  assert.ok(enableIdx > delInvIdx && enableIdx < commitIdx, 'enable sebelum commit')
  // invoices dihapus sebelum registrations (RESTRICT FK)
  assert.ok(sql.indexOf('DELETE FROM public.invoices') < sql.indexOf('DELETE FROM public.registrations'))
  // guard DO block ada sebelum delete apa pun
  assert.ok(sql.indexOf('RAISE EXCEPTION') < sql.indexOf('DELETE FROM'))
})

test('sqlString: escape single-quote', () => {
  assert.equal(sqlString("contoh 'x'"), "'contoh ''x'''")
  assert.equal(sqlString('polos'), "'polos'")
  assert.equal(sqlString(42), "'42'")
})
