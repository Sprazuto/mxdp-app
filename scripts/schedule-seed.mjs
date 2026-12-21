#!/usr/bin/env node
/**
 * schedule-seed.mjs — seed / status / clean untuk jadwal mengajar mingguan
 * (public.teaching_schedules, migrasi 15) pada proyek Supabase MXDP.
 *
 * Menjadwalkan SEMUA rombel yang punya penugasan rombel_teachers (5 rombel
 * hasil staff-seed): Senin–Jumat, ±6 slot per hari (doa pembuka, dua blok
 * kegiatan, istirahat, penutup) dengan jam sedikit berbeda per jenjang.
 * Setiap slot dipegang oleh guru yang terdaftar di rombel_teachers —
 * rombel berguru-ganda (TK B Matahari) dipecah bergantian tanpa bentrok.
 * Semua baris ditandai seed_tag='staff-seed-2026' (tag yang sama dengan
 * staff-seed.mjs — dihapus oleh `clean` di sini, dan ikut ter-CASCADE bila
 * staff/rombel dibersihkan).
 *
 * Subperintah:
 *   seed    Idempoten — upsert pada UNIQUE(rombel_id, day_of_week, start_time).
 *   status  Read-only — jumlah baris ber-seed_tag.
 *   clean   Hapus HANYA baris ber-seed_tag (wajib --yes).
 *
 * Kredensial (tidak pernah dicetak):
 *   NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY — dari env atau
 *   --env <path> | MXDP_ENV_FILE | ./.env.local.
 *
 * Prasyarat: migrasi 15 diterapkan + staff-seed.mjs seed sudah dijalankan
 * (tabel staff/rombel/rombel_teachers terisi).
 */

import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SEED_TAG = 'staff-seed-2026'

const argv = process.argv.slice(2)
const command = argv[0]
const flags = {}
for (let i = 1; i < argv.length; i++) {
  if (argv[i] === '--env') flags.env = argv[++i]
  else flags[argv[i].replace(/^--/, '')] = true
}
if (!['seed', 'status', 'clean'].includes(command)) {
  console.error('pakai: node scripts/schedule-seed.mjs seed|status|clean [--env path] [--yes]')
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

// --- rencana pekan per jenjang ---------------------------------------------
/* Program-key → template harian: [buka, blok1[5 hari], jeda, blok2[5 hari],
   tutup]. Jam blok bervariasi tipis per jenjang supaya grid terlihat nyata. */
const PROGRAM_PLANS = [
  {
    match: 'kelompok bermain',
    start: '07:30',
    open: 'Doa & Pembiasaan Pagi',
    block1: ['Bermain Sentra', 'Seni & Kreativitas', 'Calistung Fun', 'Sains Mini', 'Senam Pagi'],
    block2: ['Puji Syukur & Cerita', 'Motorik Kasar', 'Bermain Bebas Terpimpin', 'Musik & Gerak', 'Baca Cerita'],
  },
  {
    match: 'montessori',
    start: '08:00',
    open: 'Circle Time & Doa',
    block1: ['Practical Life', 'Language', 'Math Manipulatif', 'Sensorial', 'Circle Time'],
    block2: ['Sensorial', 'Cultural Studies', 'Art & Craft', 'Practical Life', 'Outdoor Play'],
  },
  {
    match: 'tk a',
    start: '07:45',
    open: 'Doa & Pembiasaan Pagi',
    block1: ['Pembentukan Karakter', 'Calistung', 'Tahsin & Doa Harian', 'Sains Sederhana', 'Senam Ceria'],
    block2: ['Menggambar & Mewarnai', 'Bermain Peran', 'Motorik Halus', 'Kreativitas', 'Murojaah'],
  },
  {
    match: 'tk b',
    start: '08:00',
    open: 'Doa & Apresiasi Pagi',
    block1: ['Tahsin', 'Matematika Awal', 'Sains Eksperimen', 'Tahfidz & Doa', 'Senam Ceria'],
    block2: ['Calistung', 'Bahasa Inggris Fun', 'Motorik Kasar', 'Seni & Karya', 'Proyek Kelompok'],
  },
]

/* Susun slot satu hari dari template: buka 30', blok1 60', jeda 20',
   blok2 60', tutup 10'. */
function slotsForDay(plan, dayIndex) {
  const t = (hhmm, plus) => {
    const [h, m] = hhmm.split(':').map(Number)
    const total = h * 60 + m + plus
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
  }
  const s0 = plan.start
  return [
    { start_time: s0, end_time: t(s0, 30), subject: plan.open },
    { start_time: t(s0, 30), end_time: t(s0, 90), subject: plan.block1[dayIndex] },
    { start_time: t(s0, 90), end_time: t(s0, 110), subject: 'Istirahat & Makan Bersama' },
    { start_time: t(s0, 110), end_time: t(s0, 170), subject: plan.block2[dayIndex] },
    { start_time: t(s0, 170), end_time: t(s0, 180), subject: 'Refleksi & Doa Pulang' },
  ]
}

function planFor(program) {
  const key = (program ?? '').toLowerCase()
  return PROGRAM_PLANS.find((p) => key.includes(p.match)) ?? PROGRAM_PLANS[0]
}

// --- subperintah -------------------------------------------------------------
async function cmdStatus() {
  console.log('== jadwal:status ==')
  const r = await rest('teaching_schedules', {
    query: `select=id&seed_tag=eq.${SEED_TAG}`,
    prefer: 'count=exact',
  })
  console.log(`teaching_schedules: ${r.count ?? r.rows.length} baris ber-seed_tag`)
}

async function cmdClean() {
  if (!flags.yes) {
    console.error('clean butuh --yes')
    process.exit(1)
  }
  console.log('== jadwal:clean ==')
  const r = await rest(`teaching_schedules?seed_tag=eq.${SEED_TAG}`, {
    method: 'DELETE',
    prefer: 'return=representation',
  })
  console.log(`teaching_schedules: ${r.rows.length} baris dihapus`)
}

async function cmdSeed() {
  console.log('== jadwal:seed ==')
  const rombels = (await rest('rombel?select=id,name,program&is_active=eq.true&order=name')).rows
  const assignments = (await rest('rombel_teachers?select=rombel_id,staff_id&order=is_homeroom.desc')).rows
  const teachersByRombel = new Map()
  for (const a of assignments) {
    const list = teachersByRombel.get(a.rombel_id) ?? []
    list.push(a.staff_id)
    teachersByRombel.set(a.rombel_id, list)
  }

  const rows = []
  for (const rombel of rombels) {
    const teachers = teachersByRombel.get(rombel.id)
    if (!teachers?.length) {
      console.log(`lewati ${rombel.name}: tidak ada guru terdaftar`)
      continue
    }
    const plan = planFor(rombel.program)
    for (let day = 1; day <= 5; day++) {
      for (const [slotIdx, slot] of slotsForDay(plan, day - 1).entries()) {
        rows.push({
          staff_id: teachers[(day + slotIdx) % teachers.length],
          rombel_id: rombel.id,
          day_of_week: day,
          ...slot,
          seed_tag: SEED_TAG,
        })
      }
    }
  }
  if (rows.length === 0) {
    console.log('Tidak ada rombel berguru — jalankan staff-seed.mjs seed dulu.')
    return
  }
  const res = await rest('teaching_schedules', {
    method: 'POST',
    body: rows,
    prefer: 'resolution=merge-duplicates,return=representation',
    query: 'on_conflict=rombel_id,day_of_week,start_time',
  })
  console.log(`teaching_schedules: ${res.rows.length} baris di-upsert (${rombels.length} rombel × 5 hari)`)
}

if (command === 'seed') await cmdSeed()
else if (command === 'status') await cmdStatus()
else await cmdClean()
