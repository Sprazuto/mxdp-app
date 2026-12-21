#!/usr/bin/env node
/**
 * report-seed.mjs — seed / clean laporan perkembangan (progress_reports,
 * migrasi 16) untuk demo dan verifikasi RLS live. Semua baris ditandai
 * `seed_tag = 'staff-seed-2026'` (kolom internal, tidak digrant ke
 * authenticated) sehingga bisa dibersihkan selektif.
 *
 * Yang dibuat:
 *   - 'Semester Ganjil 2025/2026' PUBLISHED untuk ~3 siswa pertama tiap
 *     rombel hasil staff-seed (narasi realistis per aspek, penulis = wali
 *     kelas rombel tsb), diterbitkan ±14 hari lalu.
 *   - 1 DRAFT 'Semester Genap 2025/2026' untuk siswa ke-4 KB Ceria —
 *     memperlihatkan alur draft di UI guru.
 *   - Fixture verifikasi orang tua (REG-DUMMY-001 tertaut ke akun
 *     orangtua.dummy): 1 PUBLISHED + 1 DRAFT periode
 *     'VERIFY-DRAFT-JANGAN-TERBIT'; untuk REG-DUMMY-002 (tak tertaut):
 *     1 PUBLISHED periode 'VERIFY-REG2-JANGAN-LIHAT'.
 *
 * Subperintah:
 *   seed   Idempoten (upsert on_conflict registration_id,period).
 *   status Jumlah baris ber-seed_tag pada progress_reports.
 *   clean  Hapus HANYA baris ber-seed_tag (wajib --yes).
 *
 * Kredensial (tidak pernah dicetak):
 *   NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY — dari env atau
 *   --env <path> | MXDP_ENV_FILE | ./.env.local.
 */

import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SEED_TAG = 'staff-seed-2026'
const PERIOD_PUBLISHED = 'Semester Ganjil 2025/2026'
const PERIOD_DRAFT = 'Semester Genap 2025/2026'
const PERIOD_PARENT_DRAFT = 'VERIFY-DRAFT-JANGAN-TERBIT'
const PERIOD_REG2 = 'VERIFY-REG2-JANGAN-LIHAT'

/* Fixture ids — sama seperti verify-parent-rls-live.mjs. */
const REG1_ID = '8ef7e7fa-e64f-4891-b28f-2bcc63f75d33' // REG-DUMMY-001 (tertaut)
const REG2_ID = 'fd013195-d23c-4b70-b44e-6f41b5b2beb3' // REG-DUMMY-002 (tidak tertaut)

const argv = process.argv.slice(2)
const command = argv[0]
const flags = {}
for (let i = 1; i < argv.length; i++) {
  if (argv[i] === '--env') flags.env = argv[++i]
  else flags[argv[i].replace(/^--/, '')] = true
}
if (!['seed', 'status', 'clean'].includes(command)) {
  console.error('pakai: node scripts/report-seed.mjs seed|status|clean [--env path] [--yes]')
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

/* --------------------------------------------------------------------------
   Narasi per aspek — 4 variasi deterministik per rombel-student index agar
   tiap laporan terasa ditulis guru, bukan copy-paste.
   ------------------------------------------------------------------------ */
const ASPECT_TEXTS = {
  MOTORIK: [
    'Motorik kasar berkembang baik: melompat satu kaki, memanjat, dan berlari seimbang. Motorik halus mulai terampil menggunting pola lurus dan menjiplak bentuk sederhana.',
    'Anak aktif bergerak; mampu melempar dan menangkap bola besar. Memegang pensil mulai tepat, menulis huruf namanya dengan bantuan titik-titik.',
    'Koordinasi mata-tangan membaik — menyusun balok menara tinggi tanpa jatuh dan mulai meronce manik-manik dengan pola warna.',
    'Berani mencoba aktivitas fisik baru seperti berguling dan merangkak di terowongan. Perlu stimulasi lanjutan pada kemampuan menggunting bentuk lengkung.',
  ],
  BAHASA: [
    'Kosakata bertambah pesat; berani bercerita di depan kelas tentang pengalaman akhir pekan. Memahami instruksi dua langkah dengan baik.',
    'Mulai bertanya "mengapa" dan "bagaimana" secara runtut. Mampu menyebutkan nama lengkap, usia, dan nama orang tuanya dengan jelas.',
    'Senang mendengarkan cerita dan dapat menebak alur lanjutannya. Mengenal beberapa huruf awal nama dan menunjuk suku kata dengan bantuan.',
    'Bicara semakin jelas dan mudah dipahami orang di luar keluarga. Masih perlu dorongan untuk menyampaikan kebutuhan dengan kalimat lengkap.',
  ],
  SOSIAL: [
    'Mulai bermain kooperatif: berbagi alat main, menunggu giliran, dan menenangkan teman yang menangis. Percaya diri tampil di circle time.',
    'Anak hangat dan mudah bergaul; sudah punya beberapa teman akrab. Belajar mengungkapkan kekecewaan dengan kata-kata, bukan tangisan.',
    'Mandiri dalam rutinitas: memakai sepatu, membereskan mainan, dan mencuci tangan tanpa diingatkan. Emosi mulai bisa dikelola saat kalah bermain.',
    'Semakin berani bergabung dengan kelompok bermain baru. Perlu dukungan saat menghadapi konflik merebut mainan — sudah mulai belajar bernegosiasi.',
  ],
  KOGNITIF: [
    'Mengenal konsep bilangan 1-10, mengelompokkan benda berdasar warna dan bentuk, serta melengkapi pola AB-AB secara mandiri.',
    'Rasa ingin tahu tinggi; melakukan percobaan sederhana (apung-tenggelam) dan menjelaskan hasilnya. Mengenal huruf-huruf nama sendiri.',
    'Mampu menceritakan kembali urutan kegiatan tadi pagi dengan benar. Mengenal lambang bilangan sampai 5 dan memasangkan jumlah benda.',
    'Fokus pada aktivitas meja meningkat hingga ±15 menit. Mengenal bentuk dasar, membedakan besar-kecil, dan mulai memahami konsep "lebih banyak".',
  ],
  AGAMA_MORAL: [
    'Terbiasa berdoa sebelum dan sesudah kegiatan dengan khusyuk. Mengenal perilaku jujur, sopan, dan berbagi; menghafal beberapa doa harian.',
    'Menunjukkan sikap hormat kepada guru dan kasih sayang kepada teman. Mengenal rukun Islam secara sederhana dan mengucap salam dengan jelas.',
    'Sudah bisa memimpin doa makan secara bergantian. Mengenal kisah nabi sederhana dan mengaitkan perilaku baik dalam keseharian.',
    'Disiplin mengikuti tata tertib kelas dan antri dengan tertib. Mulai paham meminta maaf dan berterima kasih sebagai adab sehari-hari.',
  ],
}
const NOTES = [
  'Alhamdulillah perkembangan ananda semester ini sangat menggembirakan. Lanjutkan pembiasaan di rumah, terutama membaca cerita bersama sebelum tidur.',
  'Perkembangan ananda sesuai tahapan usia. Orang tua dapat menstimulasi motorik halus dengan kegiatan menggunting dan meronce di rumah.',
  'Ananda tumbuh menjadi anak yang mandiri dan percaya diri. Jadwal tidur yang teratur membantu konsentrasinya di kelas.',
  null,
]

const pub = {
  registration_id: '',
  rombel_id: '',
  staff_id: '',
  period: PERIOD_PUBLISHED,
  status: 'PUBLISHED',
  // ±14 hari lalu, jam sekolah WIB — terasa nyata sebagai rapor tengah tahun
  published_at: new Date(Date.now() - 14 * 86400e3).toISOString(),
}

function pickAspectTexts(i) {
  return {
    MOTORIK: ASPECT_TEXTS.MOTORIK[i % 4],
    BAHASA: ASPECT_TEXTS.BAHASA[(i + 1) % 4],
    SOSIAL: ASPECT_TEXTS.SOSIAL[(i + 2) % 4],
    KOGNITIF: ASPECT_TEXTS.KOGNITIF[(i + 3) % 4],
    AGAMA_MORAL: ASPECT_TEXTS.AGAMA_MORAL[i % 4],
  }
}

async function cmdSeed() {
  console.log('== report:seed ==')

  const staffRes = await rest('staff', { query: `select=id,full_name,role&seed_tag=eq.${SEED_TAG}` })
  const staffById = new Map(staffRes.rows.map((s) => [s.id, s]))
  const kepsek = staffRes.rows.find((s) => s.role === 'KEPALA_SEKOLAH')
  if (!kepsek) {
    console.error('staff seed belum jalan — jalankan `npm run staf:seed` dulu')
    process.exit(1)
  }

  const rombelRes = await rest('rombel', { query: `select=id,name&seed_tag=eq.${SEED_TAG}` })
  const rombelById = new Map(rombelRes.rows.map((r) => [r.id, r.name]))
  const rtRes = await rest('rombel_teachers', {
    query: `select=rombel_id,staff_id,is_homeroom&rombel_id=in.(${rombelRes.rows.map((r) => r.id).join(',')})`,
  })
  // rombel_id → wali kelas (is_homeroom, fallback guru pertama)
  const homeroomByRombel = new Map()
  for (const rt of rtRes.rows) {
    if (rt.is_homeroom || !homeroomByRombel.has(rt.rombel_id)) {
      homeroomByRombel.set(rt.rombel_id, rt.staff_id)
    }
  }

  const regRes = await rest('registrations', {
    query:
      `select=id,registration_number,child_full_name,rombel_id` +
      `&seed_tag=eq.${SEED_TAG}&status=eq.ACCEPTED&order=child_full_name`,
  })
  const byRombel = new Map()
  for (const r of regRes.rows) {
    if (!r.rombel_id) continue
    const list = byRombel.get(r.rombel_id) ?? []
    list.push(r)
    byRombel.set(r.rombel_id, list)
  }

  const rows = []
  for (const [rombelId, students] of byRombel) {
    const staffId = homeroomByRombel.get(rombelId) ?? kepsek.id
    students.slice(0, 3).forEach((st, i) => {
      rows.push({
        ...pub,
        registration_id: st.id,
        rombel_id: rombelId,
        staff_id: staffId,
        aspects: pickAspectTexts(i),
        notes: NOTES[i % NOTES.length],
        seed_tag: SEED_TAG,
      })
    })
    // Satu draft periode berikutnya untuk siswa ke-4 KB Ceria — demo alur draft
    if (rombelById.get(rombelId) === 'KB Ceria' && students[3]) {
      rows.push({
        registration_id: students[3].id,
        rombel_id: rombelId,
        staff_id: staffId,
        period: PERIOD_DRAFT,
        aspects: pickAspectTexts(1),
        notes: 'Draft — belum diterbitkan ke orang tua.',
        status: 'DRAFT',
        published_at: null,
        seed_tag: SEED_TAG,
      })
    }
  }

  // Fixture verifikasi orang tua — anak tertaut & tidak tertaut
  rows.push(
    {
      registration_id: REG1_ID,
      rombel_id: null,
      staff_id: kepsek.id,
      period: PERIOD_PUBLISHED,
      aspects: pickAspectTexts(0),
      notes: 'Fixture verifikasi — laporan terbit untuk orang tua tertaut.',
      status: 'PUBLISHED',
      published_at: pub.published_at,
      seed_tag: SEED_TAG,
    },
    {
      registration_id: REG1_ID,
      rombel_id: null,
      staff_id: kepsek.id,
      period: PERIOD_PARENT_DRAFT,
      aspects: pickAspectTexts(2),
      notes: 'Fixture verifikasi — draft ini tidak boleh terlihat orang tua.',
      status: 'DRAFT',
      published_at: null,
      seed_tag: SEED_TAG,
    },
    {
      registration_id: REG2_ID,
      rombel_id: null,
      staff_id: kepsek.id,
      period: PERIOD_REG2,
      aspects: pickAspectTexts(3),
      notes: 'Fixture verifikasi — anak lain, tidak boleh terlihat.',
      status: 'PUBLISHED',
      published_at: pub.published_at,
      seed_tag: SEED_TAG,
    }
  )

  const res = await upsert('progress_reports', rows, 'registration_id,period')
  const published = res.rows.filter((r) => r.status === 'PUBLISHED').length
  const draft = res.rows.length - published
  console.log(`progress_reports: ${res.rows.length} baris (${published} terbit, ${draft} draft)`)
}

async function cmdStatus() {
  const res = await rest('progress_reports', {
    query: `select=id&seed_tag=eq.${SEED_TAG}`,
    prefer: 'count=exact',
  })
  console.log(`progress_reports ber-tag ${SEED_TAG}: ${res.count ?? res.rows.length} baris`)
}

async function cmdClean() {
  if (!flags.yes) {
    console.error('clean membutuhkan --yes')
    process.exit(1)
  }
  const res = await rest('progress_reports', {
    method: 'DELETE',
    query: `seed_tag=eq.${SEED_TAG}`,
    prefer: 'count=exact',
  })
  console.log(`progress_reports dihapus: ${res.count ?? '?'} baris`)
}

if (command === 'seed') await cmdSeed()
else if (command === 'status') await cmdStatus()
else await cmdClean()
