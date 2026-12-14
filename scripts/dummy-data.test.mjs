import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCleanSql,
  buildSeedSql,
  isDummyInvoiceNumber,
  isDummyParentEmail,
  isDummyPostTitle,
  isDummyRegistrationNumber,
  isOrphanAuthEmailCandidate,
  isStrayDummyAuthEmail,
  sanityDocIsDummy,
  selectDummyRows,
  sqlString,
  STRAY_DUMMY_AUTH_EMAILS,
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

test('isStrayDummyAuthEmail: hanya daftar literal, bukan pola', () => {
  for (const email of STRAY_DUMMY_AUTH_EMAILS) assert.ok(isStrayDummyAuthEmail(email))
  assert.ok(isStrayDummyAuthEmail('admin.dummy@example.com'))
  // penolakan — daftar tidak pernah melonggar jadi pola
  assert.ok(!isStrayDummyAuthEmail('admin.preview3@example.com'))
  assert.ok(!isStrayDummyAuthEmail('admin.dummy2@example.com'))
  assert.ok(!isStrayDummyAuthEmail('admin@example.com'))
  assert.ok(!isStrayDummyAuthEmail('orangtua.dummy@example.com')) // pola orang tua, bukan yatim
  assert.ok(!isStrayDummyAuthEmail('Admin.Dummy@Example.Com'))
  assert.ok(!isStrayDummyAuthEmail('admin.dummy@example.com.evil.org'))
  assert.ok(!isStrayDummyAuthEmail(''))
  assert.ok(!isStrayDummyAuthEmail(null))
  assert.ok(!isStrayDummyAuthEmail(undefined))
})

test('isOrphanAuthEmailCandidate: @example.com di luar dua pola dikenal', () => {
  assert.ok(isOrphanAuthEmailCandidate('admin.preview3@example.com'))
  assert.ok(isOrphanAuthEmailCandidate('siapapun@example.com'))
  // penolakan — pola dikenal dan domain lain bukan kandidat orphan
  assert.ok(!isOrphanAuthEmailCandidate('orangtua.dummy@example.com'))
  assert.ok(!isOrphanAuthEmailCandidate('orangtua.dummy9@example.com'))
  assert.ok(!isOrphanAuthEmailCandidate('admin.dummy@example.com'))
  assert.ok(!isOrphanAuthEmailCandidate('sprazuto23@yahoo.com'))
  assert.ok(!isOrphanAuthEmailCandidate('user@example.org'))
  assert.ok(!isOrphanAuthEmailCandidate(''))
  assert.ok(!isOrphanAuthEmailCandidate(null))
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
    { id: 'user-stray', email: 'admin.dummy@example.com' },
    { id: 'user-orphan', email: 'admin.preview9@example.com' },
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
  assert.deepEqual([...sel.strayAuthUserIds], ['user-stray'])
  assert.deepEqual(sel.orphanAuthUsers, [{ id: 'user-orphan', email: 'admin.preview9@example.com' }])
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

test('selectDummyRows: akun yatim tertaut ke registrasi asli = violation', () => {
  const snap = structuredClone(SNAP)
  snap.registrationParents.push({ registration_id: 'reg-real', parent_user_id: 'user-stray' })
  const sel = selectDummyRows(snap)
  assert.ok(sel.violations.some((v) => v.table === 'registration_parents' && v.id === 'reg-real|user-stray'))
})

test('selectDummyRows: akun yatim tertaut ke registrasi dummy → tautan ikut dihapus, bukan violation', () => {
  const snap = structuredClone(SNAP)
  snap.registrationParents.push({ registration_id: 'reg-dummy-2', parent_user_id: 'user-stray' })
  const sel = selectDummyRows(snap)
  assert.ok(sel.registrationParentKeys.has('reg-dummy-2|user-stray'))
  assert.equal(sel.violations.length, 0)
})

test('selectDummyRows: kandidat orphan tidak ikut terhapus', () => {
  const sel = selectDummyRows(SNAP)
  assert.ok(!sel.authUserIds.has('user-orphan'))
  assert.ok(!sel.strayAuthUserIds.has('user-orphan'))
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

test('buildCleanSql: default mempertahankan auth user dummy, --include-auth menghapusnya', () => {
  const keep = buildCleanSql()
  assert.ok(!keep.includes('DELETE FROM auth.users WHERE id IN (SELECT id FROM _dummy_users)'))
  // tautan registration_parents tetap dihapus walau user dipertahankan
  assert.ok(keep.includes('DELETE FROM public.registration_parents'))
  const withAuth = buildCleanSql({ includeAuth: true })
  assert.ok(withAuth.includes('DELETE FROM auth.users WHERE id IN (SELECT id FROM _dummy_users)'))
  // urutan: auth.users setelah registrations (link sudah hilang)
  assert.ok(withAuth.indexOf('DELETE FROM public.registrations') < withAuth.indexOf('DELETE FROM auth.users'))
})

test('buildCleanSql: akun yatim SELALU dihapus (tanpa --include-auth) dan guard-nya ada', () => {
  for (const sql of [buildCleanSql(), buildCleanSql({ includeAuth: true })]) {
    assert.ok(sql.includes('DELETE FROM auth.users WHERE id IN (SELECT id FROM _stray_users)'))
    // urutan: yatim dihapus setelah registrations
    assert.ok(sql.indexOf('DELETE FROM public.registrations') < sql.indexOf('DELETE FROM auth.users'))
    // tautan registration_parents akun yatim ikut dihapus
    assert.ok(sql.includes('parent_user_id IN (SELECT id FROM _stray_users)'))
    // guard menolak bila akun yatim tertaut ke registrasi non-dummy
    assert.ok(sql.includes('dummy_clean_guard: akun auth yatim tertaut ke registrasi non-dummy'))
  }
  // seleksi yatim harus daftar literal — tidak pernah pola domain longgar
  const sql = buildCleanSql()
  for (const email of STRAY_DUMMY_AUTH_EMAILS) assert.ok(sql.includes(`'${email}'`))
  assert.ok(!sql.includes(`email LIKE '%@example.com'`))
  // verifikasi pasca-commit menghitung yatim tersisa
  assert.ok(sql.includes('stray_auth_users'))
})

// ---------------------------------------------------------------------------
// buildSeedSql — set lengkap + id dipin (dirujuk verify-parent-rls-live.mjs).
// ---------------------------------------------------------------------------

test('buildSeedSql: mencakup seluruh fixture dummy dengan id yang dipin', () => {
  const sql = buildSeedSql('admin@example.com')
  // kedua registrasi + id pinned
  assert.ok(sql.includes("'REG-DUMMY-001'") && sql.includes("'8ef7e7fa-e64f-4891-b28f-2bcc63f75d33'"))
  assert.ok(sql.includes("'REG-DUMMY-002'") && sql.includes("'fd013195-d23c-4b70-b44e-6f41b5b2beb3'"))
  // tiga invoice: 2 SENT + 1 DRAFT
  for (const num of ['INV-DUMMY-001', 'INV-DUMMY-002', 'INV-DUMMY-003']) {
    assert.ok(sql.includes(`'${num}'`), `${num} hilang`)
  }
  assert.ok(sql.includes("'1883843d-ce6a-4e4b-8117-0c5b041ce533'")) // DRAFT invoice id
  // post PUBLISHED untuk REG-002 + post DRAFT untuk REG-001
  assert.ok(sql.includes("'33f88d49-8e78-4f3b-b5f6-c241c22dc5cb'"))
  assert.ok(sql.includes("'527ca8a4-a91d-4875-9a79-505539e8fece'"))
  assert.ok(sql.includes('DUMMY — Draft Kegiatan'))
  // attendance + payment REG-002
  assert.ok(sql.includes("'bf4e65ed-ed68-4bc9-bab1-b811c661fbbe'"))
  assert.ok(sql.includes("'2ac10d38-60b9-4771-a04d-7ae809e40eb5'"))
  // satu transaksi
  assert.ok(sql.startsWith('BEGIN;'))
  assert.ok(sql.includes('\nCOMMIT;'))
})

test('buildSeedSql: hanya REG-DUMMY-001 yang ditautkan ke orang tua dummy', () => {
  const sql = buildSeedSql('admin@example.com')
  const linkInserts = sql.match(/INSERT INTO public\.registration_parents/g) ?? []
  assert.equal(linkInserts.length, 1)
  assert.ok(sql.includes("r.registration_number = 'REG-DUMMY-001' AND u.email = 'orangtua.dummy@example.com'"))
})

test('buildSeedSql: invoice DRAFT tidak menyetel status_changed_by, SENT menyetelnya', () => {
  const sql = buildSeedSql('admin@example.com')
  // statement INSERT per-invoice diakhiri ",'status', created_by, status_changed_by"
  // tepat sebelum "FROM public.registrations"
  const stmt = (num) =>
    sql.split(';').find((s) => s.includes('INSERT INTO public.invoices') && s.includes(`'${num}'`)) ?? ''
  const draftStmt = stmt('INV-DUMMY-003')
  assert.ok(draftStmt.includes("'DRAFT'"), 'INV-DUMMY-003 harus DRAFT')
  assert.ok(draftStmt.includes(', NULL\nFROM public.registrations'), 'status_changed_by DRAFT harus NULL')
  const sentStmt = stmt('INV-DUMMY-001')
  assert.ok(sentStmt.includes("'SENT'"))
  assert.ok(!sentStmt.includes(', NULL\nFROM public.registrations'), 'status_changed_by SENT harus admin')
})

test('sqlString: escape single-quote', () => {
  assert.equal(sqlString("contoh 'x'"), "'contoh ''x'''")
  assert.equal(sqlString('polos'), "'polos'")
  assert.equal(sqlString(42), "'42'")
})
