#!/usr/bin/env node
/**
 * staff-seed.mjs — seed / status / clean untuk data portal staf (/staf) pada
 * proyek Supabase MXDP. Semua baris ditandai `seed_tag = 'staff-seed-2026'`
 * (kolom internal dari migrasi 13, tidak digrant ke authenticated) sehingga
 * bisa dibersihkan selektif tanpa menyentuh data nyata.
 *
 * Subperintah:
 *   seed    Idempoten (upsert on_conflict) — membuat:
 *           - 7 auth user staf (1 kepala sekolah + 6 guru, email @mxdp.id)
 *           - 7 baris staff, 5 rombel, 6 penugasan rombel_teachers
 *           - 74 registrasi ACCEPTED tersebar per rombel (nama realistis,
 *             TANPA kata contoh/dummy — marker hanya di seed_tag)
 *           - riwayat staff_attendance 10 hari kerja + attendance_entries
 *             siswa 5 hari kerja (sesi PAGI, recorded_by = guru rombel)
 *           - 5 leave_requests realistis (migrasi 14): 2 disetujui
 *             (SAKIT lampau + CUTI mendatang, absensi hari kerjanya ikut
 *             ditandai), 2 PENDING untuk antrean kepsek, 1 ditolak
 *   status  Read-only — jumlah baris ber-seed_tag per tabel.
 *   clean   Menghapus HANYA baris ber-seed_tag (wajib --yes). Auth user staf
 *           dipertahankan kecuali --include-auth. Tidak transaksional lintas
 *           tabel (PostgREST per tabel) — aman untuk dijalankan ulang.
 *
 * Kredensial (tidak pernah dicetak):
 *   NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY — dari env atau
 *     --env <path> | MXDP_ENV_FILE | ./.env.local.
 *   STAFF_SEED_PASSWORD — kata sandi bersama akun uji staf; fallback Keychain
 *     "MXDP Staff Seed (mxdp.vercel.app)". Tidak ada fallback default —
 *     seed menolak tanpa itu.
 */

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SEED_TAG = 'staff-seed-2026'
const KEYCHAIN_STAFF_SERVICE = 'MXDP Staff Seed (mxdp.vercel.app)'

// --- args -----------------------------------------------------------------
const argv = process.argv.slice(2)
const command = argv[0]
const flags = {}
for (let i = 1; i < argv.length; i++) {
  if (argv[i] === '--env') flags.env = argv[++i]
  else flags[argv[i].replace(/^--/, '')] = true
}
if (!['seed', 'status', 'clean'].includes(command)) {
  console.error('pakai: node scripts/staff-seed.mjs seed|status|clean [--env path] [--yes] [--include-auth]')
  process.exit(1)
}

function loadDotenv(path) {
  if (!existsSync(path)) return
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && process.env[m[1]] === undefined)
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}
loadDotenv(flags.env ?? process.env.MXDP_ENV_FILE ?? join(ROOT, '.env.local'))

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '')
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY tidak ada — isi env atau --env')
  process.exit(1)
}

function staffPassword() {
  if (process.env.STAFF_SEED_PASSWORD) return process.env.STAFF_SEED_PASSWORD
  try {
    const out = execFileSync(
      'security',
      ['find-generic-password', '-s', KEYCHAIN_STAFF_SERVICE, '-w'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    )
    return out.trim() || null
  } catch {
    return null
  }
}

// --- fixture deterministik --------------------------------------------------
const STAFF = [
  { key: 'kepsek', full_name: 'Euis Nurjamilah, S.Ag', role: 'KEPALA_SEKOLAH', position: 'Kepala Sekolah', email: 'euis.nurjamilah@mxdp.id', phone: '+6281220400601' },
  { key: 'sari', full_name: 'Sari Wulandari, S.Pd', role: 'GURU', position: 'Guru Kelompok Bermain', email: 'sari.wulandari@mxdp.id', phone: '+6281220400602' },
  { key: 'rina', full_name: 'Rina Marlina, S.Pd', role: 'GURU', position: 'Guru Kelompok Bermain', email: 'rina.marlina@mxdp.id', phone: '+6281220400603' },
  { key: 'ratna', full_name: 'Ratna Dewi, S.Pd', role: 'GURU', position: 'Guru Montessori', email: 'ratna.dewi@mxdp.id', phone: '+6281220400604' },
  { key: 'maya', full_name: 'Maya Kusuma, S.Pd', role: 'GURU', position: 'Guru TK A', email: 'maya.kusuma@mxdp.id', phone: '+6281220400605' },
  { key: 'dian', full_name: 'Dian Puspita, S.Pd', role: 'GURU', position: 'Guru TK B', email: 'dian.puspita@mxdp.id', phone: '+6281220400606' },
  { key: 'fitri', full_name: 'Fitri Handayani, S.Pd', role: 'GURU', position: 'Guru TK B', email: 'fitri.handayani@mxdp.id', phone: '+6281220400607' },
]

const ROMBELS = [
  { name: 'KB Ceria', program: 'Kelompok Bermain', teachers: ['sari'], size: 12, dobFrom: '2022-07-01', dobTo: '2024-06-30' },
  { name: 'KB Pelangi', program: 'Kelompok Bermain', teachers: ['rina'], size: 12, dobFrom: '2022-07-01', dobTo: '2024-06-30' },
  { name: 'Montessori Anggrek', program: 'Montessori', teachers: ['ratna'], size: 14, dobFrom: '2021-07-01', dobTo: '2023-06-30' },
  { name: 'TK A Melati', program: 'TK A', teachers: ['maya'], size: 17, dobFrom: '2021-07-01', dobTo: '2022-06-30' },
  { name: 'TK B Matahari', program: 'TK B', teachers: ['dian', 'fitri'], size: 19, dobFrom: '2020-07-01', dobTo: '2021-06-30' },
]
const ACADEMIC_YEAR = '2025/2026'

const BOY_NAMES = [
  'Ahmad', 'Raffa', 'Bima', 'Dzaki', 'Fajar', 'Gilang', 'Haikal', 'Ilham',
  'Kenzie', 'Luthfi', 'Nabil', 'Omar', 'Pramudya', 'Rizky', 'Satria', 'Tegar',
  'Arkan', 'Bayu', 'Cakra', 'Davin', 'Elang', 'Fakhri', 'Galih', 'Iqbal',
  'Julian', 'Khalil', 'Lingga', 'Naufal', 'Rayhan', 'Sakha', 'Tirta', 'Yusuf',
  'Zaki', 'Bagas', 'Hamzah', 'Reza', 'Danish', 'Alvaro', 'Bara', 'Fathan',
]
const GIRL_NAMES = [
  'Aisyah', 'Bilqis', 'Cinta', 'Dara', 'Elvina', 'Farah', 'Ghaida', 'Hana',
  'Intan', 'Kayla', 'Laras', 'Nadia', 'Olivia', 'Qonita', 'Rania', 'Salma',
  'Talita', 'Vira', 'Widya', 'Yasmin', 'Zahra', 'Amara', 'Bunga', 'Citra',
  'Fira', 'Gita', 'Indira', 'Kirana', 'Mira', 'Naura', 'Raisa', 'Salsabila',
  'Tiara', 'Utari', 'Vania', 'Yunita', 'Zalfa', 'Anindya', 'Keisha', 'Aleesya',
]
const FAMILY_NAMES = [
  'Ramadhan', 'Saputra', 'Pratama', 'Nugroho', 'Wijaya', 'Hidayat',
  'Firmansyah', 'Kusuma', 'Anggraini', 'Lestari', 'Maharani', 'Puspitasari',
  'Rahmawati', 'Setiawan', 'Utami', 'Siregar', 'Lubis', 'Hakim', 'Maulana',
  'Santoso', 'Wibowo', 'Gunawan', 'Hartono', 'Permata', 'Ardiansyah',
  'Nugraha', 'Ramadhani', 'Aprilia', 'Febrianti', 'Oktaviani',
]
const PARENT_MALE = ['Andi', 'Budi', 'Dedi', 'Eko', 'Fajar', 'Gunawan', 'Hendra', 'Irwan', 'Joko', 'Kurniawan', 'Lukman', 'Maman', 'Nanang', 'Oman', 'Purnama', 'Rian', 'Surya', 'Taufik', 'Ujang', 'Wahyu', 'Yusuf', 'Zulkifli', 'Asep', 'Cecep', 'Dadan', 'Eman', 'Faiz', 'Gatot', 'Herman', 'Irfan']
const PARENT_FEMALE = ['Ani', 'Bunga', 'Citra', 'Dewi', 'Endang', 'Fitria', 'Gusti', 'Herlina', 'Iis', 'Juju', 'Kartika', 'Lilis', 'Mimin', 'Nani', 'Ochi', 'Popon', 'Rina', 'Siti', 'Tati', 'Umi', 'Vina', 'Wati', 'Yati', 'Zahra', 'Ayu', 'Beta', 'Cici', 'Dina', 'Elsa', 'Fanny']

// weekday helper — last N Mon–Fri dates ending today, WIB calendar
function lastWeekdays(n) {
  const days = []
  const d = new Date(Date.now() + 7 * 3600e3) // shift to WIB before taking the date
  while (days.length < n) {
    const dow = d.getUTCDay()
    if (dow !== 0 && dow !== 6) days.unshift(d.toISOString().slice(0, 10))
    d.setUTCDate(d.getUTCDate() - 1)
  }
  return days
}

// forward twin — next N Mon–Fri dates starting tomorrow, WIB calendar
function nextWeekdays(n) {
  const days = []
  const d = new Date(Date.now() + 7 * 3600e3 + 86400e3)
  while (days.length < n) {
    const dow = d.getUTCDay()
    if (dow !== 0 && dow !== 6) days.push(d.toISOString().slice(0, 10))
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return days
}

// every Mon–Fri date inside [start, end] — mirrors decide_leave_request()
function weekdaysIn(start, end) {
  const days = []
  const d = new Date(`${start}T00:00:00Z`)
  const last = new Date(`${end}T00:00:00Z`)
  while (d.getTime() <= last.getTime()) {
    const dow = d.getUTCDay()
    if (dow !== 0 && dow !== 6) days.push(d.toISOString().slice(0, 10))
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return days
}

function buildStudents() {
  const students = []
  let i = 0
  for (const rombel of ROMBELS) {
    for (let k = 0; k < rombel.size; k++, i++) {
      const gender = i % 2 === 0 ? 'P' : 'L'
      const first = gender === 'L' ? BOY_NAMES[i % BOY_NAMES.length] : GIRL_NAMES[i % GIRL_NAMES.length]
      const family = FAMILY_NAMES[(i * 7 + k) % FAMILY_NAMES.length]
      const parentFirst = i % 3 === 0 ? PARENT_MALE[(i * 5 + k) % PARENT_MALE.length] : PARENT_FEMALE[(i * 3 + k) % PARENT_FEMALE.length]
      const parentTitle = i % 3 === 0 ? 'Bpk.' : 'Ibu'
      const spanDays = Math.max(
        1,
        Math.floor((Date.parse(rombel.dobTo) - Date.parse(rombel.dobFrom)) / 86400e3)
      )
      const dob = new Date(
        Date.parse(rombel.dobFrom) + ((i * 37 + k * 97) % spanDays) * 86400e3
      ).toISOString().slice(0, 10)
      students.push({
        registration_number: `REG-2026-${String(i + 1).padStart(3, '0')}`,
        parent_name: `${parentTitle} ${parentFirst} ${family}`,
        parent_phone: `+6281${String(20000000 + i * 137).slice(0, 9)}`,
        parent_email: `${parentFirst.toLowerCase()}.${family.toLowerCase()}${i}@gmail.com`,
        child_full_name: `${first} ${family}`,
        child_nickname: first,
        child_dob: dob,
        gender,
        program_applied: rombel.program,
        status: 'ACCEPTED',
        rombelKey: rombel.name,
        teacherKeys: rombel.teachers,
        seed_tag: SEED_TAG,
        created_at: new Date(Date.now() - ((i * 11) % 60 + 30) * 86400e3).toISOString(),
      })
    }
  }
  return students
}

// --- REST helpers -----------------------------------------------------------
const H = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
}

async function rest(path, { method = 'GET', body, prefer, query } = {}) {
  const url = `${SUPABASE_URL}/rest/v1/${path}${query ? `?${query}` : ''}`
  const res = await fetch(url, {
    method,
    headers: { ...H, ...(prefer ? { Prefer: prefer } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`${method} ${path} → ${res.status}: ${text.slice(0, 300)}`)
  }
  const count = res.headers.get('content-range')?.split('/')[1]
  const text = await res.text()
  return { rows: text ? JSON.parse(text) : [], count: count && count !== '*' ? Number(count) : null }
}

const upsert = (table, rows, onConflict) =>
  rest(table, {
    method: 'POST',
    body: rows,
    prefer: 'resolution=merge-duplicates,return=representation',
    query: `on_conflict=${onConflict}`,
  })

// --- auth admin -------------------------------------------------------------
async function listAuthUsers() {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?per_page=200`, { headers: H })
  if (!res.ok) throw new Error(`auth admin list → ${res.status}`)
  const body = await res.json()
  return body.users ?? body
}

async function ensureStaffUser(email, password, fullName, existing) {
  if (existing) {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${existing.id}`, {
      method: 'PUT',
      headers: H,
      body: JSON.stringify({ password }),
    })
    if (!res.ok) throw new Error(`auth admin update ${email} → ${res.status}`)
    return { id: existing.id, created: false }
  }
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: H,
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, seed_tag: SEED_TAG },
    }),
  })
  if (!res.ok) throw new Error(`auth admin create ${email} → ${res.status}: ${(await res.text()).slice(0, 200)}`)
  const user = await res.json()
  return { id: user.id, created: true }
}

// --- subperintah -------------------------------------------------------------
async function cmdStatus() {
  console.log('== staf:status ==')
  for (const table of ['staff', 'rombel', 'registrations', 'attendance_entries', 'staff_attendance', 'leave_requests']) {
    const r = await rest(table, {
      query: `select=id&seed_tag=eq.${SEED_TAG}`,
      prefer: 'count=exact',
    })
    console.log(`${table}: ${r.count ?? r.rows.length} baris ber-seed_tag`)
  }
  const rmb = await rest('rombel', { query: `select=id&seed_tag=eq.${SEED_TAG}` })
  const ids = rmb.rows.map((r) => r.id)
  if (ids.length) {
    const rt = await rest('rombel_teachers', {
      query: `select=rombel_id&rombel_id=in.(${ids.join(',')})`,
      prefer: 'count=exact',
    })
    console.log(`rombel_teachers: ${rt.count ?? rt.rows.length} baris (via rombel ber-tag)`)
  } else {
    console.log('rombel_teachers: 0 baris (tidak ada rombel ber-tag)')
  }
  const users = await listAuthUsers()
  const staffUsers = users.filter((u) => STAFF.some((s) => s.email === u.email))
  console.log(`auth.users: ${staffUsers.length} akun staf seed`)
}

async function cmdClean() {
  if (!flags.yes) {
    console.error('clean butuh --yes')
    process.exit(1)
  }
  console.log('== staf:clean ==')
  /* Urutan: baris anak ber-tag dulu; staff/rombel terakhir — FK CASCADE pada
     rombel_teachers + staff_attendance ikut membersihkan sisa yang tak
     ber-tag; registrations.rombel_id SET NULL tidak menyisakan FK hang. */
  const order = ['leave_requests', 'attendance_entries', 'staff_attendance', 'registrations', 'staff', 'rombel']
  for (const table of order) {
    const r = await rest(`${table}?seed_tag=eq.${SEED_TAG}`, {
      method: 'DELETE',
      prefer: 'return=representation',
    })
    console.log(`${table}: ${r.rows.length} baris dihapus`)
  }
  if (flags['include-auth']) {
    const users = await listAuthUsers()
    for (const u of users.filter((x) => STAFF.some((s) => s.email === x.email))) {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${u.id}`, { method: 'DELETE', headers: H })
      console.log(`auth ${u.email}: ${res.ok ? 'dihapus' : `gagal ${res.status}`}`)
    }
  } else {
    console.log('auth users: dipertahankan (pakai --include-auth untuk menghapus)')
  }
}

async function cmdSeed() {
  const password = staffPassword()
  if (!password) {
    console.error(
      `STAFF_SEED_PASSWORD tidak ada dan Keychain "${KEYCHAIN_STAFF_SERVICE}" tidak bisa dibaca — ` +
        `isi env STAFF_SEED_PASSWORD atau buat item Keychain tsb.`
    )
    process.exit(1)
  }

  console.log('== staf:seed ==')
  const existingUsers = await listAuthUsers()
  const userByEmail = new Map(existingUsers.map((u) => [u.email, u]))
  const staffIds = {}
  let created = 0
  for (const s of STAFF) {
    const u = await ensureStaffUser(s.email, password, s.full_name, userByEmail.get(s.email))
    staffIds[s.key] = u.id
    if (u.created) created++
  }
  console.log(`auth users: ${created} dibuat, ${STAFF.length - created} sudah ada (password disinkron)`)

  // staff rows — upsert by user_id
  const staffRows = STAFF.map((s) => ({
    user_id: staffIds[s.key],
    full_name: s.full_name,
    role: s.role,
    position: s.position,
    phone: s.phone,
    is_active: true,
    seed_tag: SEED_TAG,
  }))
  const staffRes = await upsert('staff', staffRows, 'user_id')
  const staffRowIdByKey = new Map(staffRes.rows.map((r) => [r.user_id, r.id]))
  const staffPk = Object.fromEntries(STAFF.map((s) => [s.key, staffRowIdByKey.get(staffIds[s.key])]))
  console.log(`staff: ${staffRes.rows.length} baris`)

  // rombel + penugasan
  const rombelRes = await upsert(
    'rombel',
    ROMBELS.map((r) => ({ name: r.name, program: r.program, academic_year: ACADEMIC_YEAR, is_active: true, seed_tag: SEED_TAG })),
    'name'
  )
  const rombelIdByName = new Map(rombelRes.rows.map((r) => [r.name, r.id]))
  const assignments = ROMBELS.flatMap((r) =>
    r.teachers.map((t, i) => ({
      rombel_id: rombelIdByName.get(r.name),
      staff_id: staffPk[t],
      is_homeroom: i === 0,
    }))
  )
  const rtRes = await upsert('rombel_teachers', assignments, 'rombel_id,staff_id')
  console.log(`rombel: ${rombelRes.rows.length}, rombel_teachers: ${rtRes.rows.length}`)

  // 74 siswa
  const students = buildStudents()
  const regRows = students.map(({ rombelKey, teacherKeys, ...s }) => ({
    ...s,
    rombel_id: rombelIdByName.get(rombelKey),
  }))
  const regRes = await upsert('registrations', regRows, 'registration_number')
  const regIdByNum = new Map(regRes.rows.map((r) => [r.registration_number, r.id]))
  console.log(`registrations (siswa): ${regRes.rows.length}`)

  // staff_attendance — 10 hari kerja terakhir
  const workdays = lastWeekdays(10)
  const attRows = []
  STAFF.forEach((s, si) => {
    workdays.forEach((day, di) => {
      const mark = (si * 17 + di * 13) % 97
      if (mark === 5) {
        attRows.push({ staff_id: staffPk[s.key], work_date: day, status: 'SAKIT', check_in_at: null, check_out_at: null, notes: 'Sakit — surat dokter menyusul', seed_tag: SEED_TAG })
      } else if (mark === 23) {
        attRows.push({ staff_id: staffPk[s.key], work_date: day, status: 'IZIN', check_in_at: null, check_out_at: null, notes: 'Izin keperluan keluarga', seed_tag: SEED_TAG })
      } else {
        const cin = `${day}T0${6 + ((si + di) % 2)}:${String((40 + si * 7 + di * 11) % 60).padStart(2, '0')}:00+07:00`
        const cout = `${day}T1${2 + ((si + di) % 2)}:${String(((si * 3 + di * 17) % 55)).padStart(2, '0')}:00+07:00`
        attRows.push({ staff_id: staffPk[s.key], work_date: day, status: 'HADIR', check_in_at: cin, check_out_at: cout, notes: null, seed_tag: SEED_TAG })
      }
    })
  })
  const attRes = await upsert('staff_attendance', attRows, 'staff_id,work_date')
  console.log(`staff_attendance: ${attRes.rows.length}`)

  // attendance_entries siswa — 5 hari kerja, sesi PAGI, recorded_by guru rombel
  const kidDays = lastWeekdays(5)
  const entryRows = []
  for (const st of students) {
    const idx = students.indexOf(st)
    const teacherUid = staffIds[st.teacherKeys[0]]
    for (const day of kidDays) {
      const di = kidDays.indexOf(day)
      const mark = (idx * 31 + di * 7) % 100
      const status = mark < 88 ? 'HADIR' : mark < 93 ? 'SAKIT' : mark < 97 ? 'IZIN' : 'ALPA'
      entryRows.push({
        registration_id: regIdByNum.get(st.registration_number),
        attendance_date: day,
        session: 'PAGI',
        status,
        notes: status === 'SAKIT' ? 'Info orang tua via WA' : status === 'IZIN' ? 'Izin keluarga' : null,
        recorded_by: teacherUid,
        updated_by: teacherUid,
        seed_tag: SEED_TAG,
      })
    }
  }
  const entRes = await upsert('attendance_entries', entryRows, 'registration_id,attendance_date,session')
  console.log(`attendance_entries: ${entRes.rows.length}`)

  // leave_requests — contoh pengajuan tampak-nyata (migrasi 14). Tidak ada
  // natural key, jadi seed lama ber-tag dihapus dulu lalu diisi ulang.
  try {
    await rest('leave_requests?select=id&limit=1')
    await rest(`leave_requests?seed_tag=eq.${SEED_TAG}`, { method: 'DELETE' })
    const past = lastWeekdays(8)
    const future = nextWeekdays(8)
    const daysAgo = (n) => new Date(Date.now() - n * 86400e3).toISOString()
    const leaves = [
      {
        staff_id: staffPk.sari, kind: 'SAKIT',
        start_date: past[1], end_date: past[2],
        reason: 'Demam dan batuk — disarankan istirahat oleh dokter.',
        attachment_url: '/dokumen/surat-dokter-sari.pdf',
        status: 'APPROVED', decided_by: staffPk.kepsek, decided_at: daysAgo(4),
        decision_notes: 'Semoga lekas sembuh, Bu Sari.',
      },
      {
        staff_id: staffPk.maya, kind: 'CUTI',
        start_date: future[1], end_date: future[3],
        reason: 'Cuti tahunan — acara keluarga di Yogyakarta.',
        status: 'APPROVED', decided_by: staffPk.kepsek, decided_at: daysAgo(1),
        decision_notes: 'Disetujui — tugas dialihkan ke guru pendamping.',
      },
      {
        staff_id: staffPk.dian, kind: 'IZIN',
        start_date: future[4], end_date: future[4],
        reason: 'Menghadiri pernikahan keluarga di Bandung.',
        status: 'PENDING',
      },
      {
        staff_id: staffPk.rina, kind: 'CUTI',
        start_date: future[5], end_date: future[7],
        reason: 'Cuti tahunan — liburan keluarga.',
        status: 'REJECTED', decided_by: staffPk.kepsek, decided_at: daysAgo(2),
        decision_notes: 'Bentrok dengan pekan penilaian — mohon ajukan pekan berikutnya.',
      },
      {
        staff_id: staffPk.fitri, kind: 'IZIN',
        start_date: future[0], end_date: future[0],
        reason: 'Mengurus administrasi BPJS anak.',
        status: 'PENDING',
      },
    ]
    const lrRes = await rest('leave_requests', {
      method: 'POST',
      /* PostgREST demands uniform keys across the array — fill every
         optional field explicitly. */
      body: leaves.map((l) => ({
        attachment_url: null,
        decided_by: null,
        decided_at: null,
        decision_notes: null,
        ...l,
        seed_tag: SEED_TAG,
      })),
      prefer: 'return=representation',
    })
    console.log(`leave_requests: ${lrRes.rows.length}`)

    /* Mirror decide_leave_request(): mark the weekdays of APPROVED
       requests, never clobbering a recorded check-in. */
    const markStaffIds = [...new Set(leaves.filter((l) => l.status === 'APPROVED').map((l) => l.staff_id))]
    const markDays = [...new Set(
      leaves.filter((l) => l.status === 'APPROVED').flatMap((l) => weekdaysIn(l.start_date, l.end_date))
    )]
    if (markDays.length) {
      const existing = await rest('staff_attendance', {
        query:
          `select=id,staff_id,work_date,check_in_at` +
          `&staff_id=in.(${markStaffIds.join(',')})` +
          `&work_date=in.(${markDays.join(',')})`,
      })
      const hasCheckIn = new Set(
        existing.rows.filter((r) => r.check_in_at).map((r) => `${r.staff_id}|${r.work_date}`)
      )
      const upRows = []
      for (const l of leaves.filter((x) => x.status === 'APPROVED')) {
        for (const day of weekdaysIn(l.start_date, l.end_date)) {
          if (hasCheckIn.has(`${l.staff_id}|${day}`)) continue
          upRows.push({
            staff_id: l.staff_id,
            work_date: day,
            status: l.kind,
            check_in_at: null,
            check_out_at: null,
            notes: `Pengajuan ${l.kind.toLowerCase()} disetujui`,
            seed_tag: SEED_TAG,
          })
        }
      }
      if (upRows.length) {
        const r = await upsert('staff_attendance', upRows, 'staff_id,work_date')
        console.log(`staff_attendance (cuti/izin disetujui): ${r.rows.length}`)
      }
    }
  } catch (e) {
    console.warn(`leave_requests dilewati (${String(e).slice(0, 120)}) — migrasi 14 belum diterapkan?`)
  }

  console.log('\nSelesai. Akun uji staf (sandi dari STAFF_SEED_PASSWORD/Keychain):')
  for (const s of STAFF) console.log(`  ${s.email} — ${s.full_name} (${s.role})`)
}

if (command === 'seed') await cmdSeed()
else if (command === 'status') await cmdStatus()
else await cmdClean()
