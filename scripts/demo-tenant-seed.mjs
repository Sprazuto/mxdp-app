#!/usr/bin/env node
/**
 * demo-tenant-seed.mjs — isi konten Sanity untuk tenant DEMO white-label
 * (KB Cerita Ceria — sekolah fiktif). Menarget dataset non-production lewat
 * env: MXDP_ENV_FILE | --env <path> | ./.env.local | ~/mxdp-app/.env.local.
 *
 * Yang dibuat (idempoten — createOrReplace pada _id terpin `demo-*`):
 *   - 6 aset gambar pastel buatan lokal (tidak ada foto nyata)
 *   - siteSettings, homePage (semua bagian terisi)
 *   - 3 program, 4 facility, 4 teacher (provenance 'contoh' pada teacher)
 *
 * Guard: MENOLAK berjalan bila NEXT_PUBLIC_SANITY_DATASET === 'production'
 *   atau dokumen live tanpa prefix demo- sudah ada (kecuali --force).
 *   Tidak pernah mencetak nilai env.
 *
 * Pakai: node scripts/demo-tenant-seed.mjs --env clients/mxdp-demo/.env.local
 */

import { deflateSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const API_VERSION = '2024-01-01'

// ---------------------------------------------------------------------------
// env loading (no value is ever printed)
// ---------------------------------------------------------------------------
function parseEnv(content) {
  const out = {}
  for (const line of content.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
    if (!m) continue
    let v = m[2]
    if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1)
    out[m[1]] = v
  }
  return out
}

const envFlag = process.argv.indexOf('--env')
const envPath =
  envFlag > -1
    ? process.argv[envFlag + 1]
    : process.env.MXDP_ENV_FILE ||
      (process.argv.includes('--main-env') ? null : './.env.local')
const candidates = [envPath, join(homedir(), 'mxdp-app/.env.local')].filter(Boolean)
let env = {}
for (const p of candidates) {
  try {
    env = parseEnv(readFileSync(p, 'utf8'))
    break
  } catch {
    /* next candidate */
  }
}
for (const k of [
  'NEXT_PUBLIC_SANITY_PROJECT_ID',
  'NEXT_PUBLIC_SANITY_DATASET',
  'SANITY_API_TOKEN',
]) {
  if (process.env[k]) env[k] = process.env[k]
}

const PROJECT = env.NEXT_PUBLIC_SANITY_PROJECT_ID
const DATASET = env.NEXT_PUBLIC_SANITY_DATASET
const TOKEN = env.SANITY_API_TOKEN

if (!PROJECT || !DATASET || !TOKEN) {
  console.error('env kurang: NEXT_PUBLIC_SANITY_PROJECT_ID / NEXT_PUBLIC_SANITY_DATASET / SANITY_API_TOKEN')
  process.exit(1)
}
if (DATASET === 'production' && !process.argv.includes('--force')) {
  console.error('DITOLAK: dataset production — script ini hanya untuk dataset demo.')
  process.exit(1)
}

const api = (path) => `https://${PROJECT}.api.sanity.io/v${API_VERSION}${path}`
const headers = { Authorization: `Bearer ${TOKEN}` }

// ---------------------------------------------------------------------------
// PNG generation — pastel placeholders, no real photos
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c
  }
  return t
})()
const crc32 = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}
function png(width, height, pixelAt) {
  const stride = width * 3 + 1
  const raw = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    const row = y * stride
    raw[row] = 0
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixelAt(x, y)
      const i = row + 1 + x * 3
      raw[i] = r
      raw[i + 1] = g
      raw[i + 2] = b
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // truecolor RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}
const hex = (h) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
]
// Soft vertical blend with a lighter circle — readable as a placeholder.
function placeholder(c1, c2, accent) {
  const a = hex(c1)
  const b = hex(c2)
  const s = hex(accent)
  return png(800, 600, (x, y) => {
    const t = y / 600
    const base = a.map((v, i) => Math.round(v + (b[i] - v) * t))
    const dx = x - 560
    const dy = y - 180
    if (dx * dx + dy * dy < 110 * 110) return s
    return base
  })
}

async function uploadImage(buffer, filename) {
  const res = await fetch(`${api(`/assets/images/${DATASET}`)}?filename=${encodeURIComponent(filename)}`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'image/png' },
    body: buffer,
  })
  if (!res.ok) throw new Error(`upload ${filename}: HTTP ${res.status} ${await res.text()}`)
  const json = await res.json()
  return json.document._id // e.g. image-<hash>-800x600-png
}

async function mutate(mutations) {
  const res = await fetch(api(`/data/mutate/${DATASET}`), {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ mutations }),
  })
  if (!res.ok) throw new Error(`mutate: HTTP ${res.status} ${await res.text()}`)
  return res.json()
}

async function guardEmptyDataset() {
  if (process.argv.includes('--force')) return
  const res = await fetch(api(`/data/query/${DATASET}?query=${encodeURIComponent('count(*[!(_id in path("demo-**")) && !(_id in path("_.**"))])')}`), { headers })
  if (!res.ok) throw new Error(`guard query: HTTP ${res.status}`)
  const { result } = await res.json()
  if (result > 0) {
    console.error(`DITOLAK: dataset '${DATASET}' sudah berisi ${result} dokumen non-demo. Pakai --force untuk menimpa.`)
    process.exit(1)
  }
}

// ---------------------------------------------------------------------------
// seed
// ---------------------------------------------------------------------------
const SITE = 'KB Cerita Ceria'

async function main() {
  console.log(`target: project=${PROJECT} dataset=${DATASET}`)
  await guardEmptyDataset()

  // 1. images
  console.log('mengunggah aset gambar demo…')
  const img = {
    hero: await uploadImage(placeholder('#ffd9e8', '#cde7ff', '#fff3b0'), 'demo-hero.png'),
    profile: await uploadImage(placeholder('#d9f2e4', '#ffe9d6', '#ffd9e8'), 'demo-profile.png'),
    env1: await uploadImage(placeholder('#e6ddff', '#d9f2e4', '#cde7ff'), 'demo-ruang-bermain.png'),
    env2: await uploadImage(placeholder('#fff3c9', '#ffd9e8', '#d9f2e4'), 'demo-taman.png'),
    t1: await uploadImage(placeholder('#ffd9e8', '#e6ddff', '#ffffff'), 'demo-guru-1.png'),
    t2: await uploadImage(placeholder('#cde7ff', '#d9f2e4', '#ffffff'), 'demo-guru-2.png'),
    t3: await uploadImage(placeholder('#d9f2e4', '#fff3c9', '#ffffff'), 'demo-guru-3.png'),
    t4: await uploadImage(placeholder('#ffe9d6', '#cde7ff', '#ffffff'), 'demo-guru-4.png'),
  }
  const imgRef = (id, alt) => ({
    _type: 'image',
    asset: { _type: 'reference', _ref: id },
    alt,
  })

  // 2. documents
  const docs = [
    {
      _id: 'demo-siteSettings',
      _type: 'siteSettings',
      siteName: SITE,
      tagline: 'Kelompok Bermain & Taman Kanak-kanak — SITUS DEMO',
      siteDescription:
        `${SITE} adalah sekolah fiktif untuk demonstrasi template ini. ` +
        'Semua nama, alamat, dan data pada situs ini adalah contoh — bukan sekolah nyata.',
      logo: imgRef(img.hero, `Logo ${SITE} (demo)`),
      favicon: imgRef(img.t3, 'Favicon demo'),
      theme: {
        pink: '#ff9fc8',
        peach: '#ffd9b0',
        mint: '#b7e6cf',
        sky: '#a8d4f5',
        lav: '#d5c8f5',
      },
      contactEmail: 'halo@kb-cerita-ceria.demo.id',
      contactPhone: '(021) 555-0123',
      whatsappNumber: '6281200000011',
      address: 'Jl. Kenanga Contoh No. 12, Kota Demo, Indonesia 16123',
      operatingHours: 'Senin–Jumat, 07.30–11.30 (jadwal contoh)',
      socialMedia: {
        instagram: 'https://instagram.com/kb.ceritaceria.demo',
        facebook: 'https://facebook.com/kbceritaceria.demo',
      },
      seo: {
        defaultTitle: `${SITE} — Kelompok Bermain & TK (Situs Demo)`,
        defaultDescription:
          `Situs demonstrasi ${SITE}: contoh tampilan template untuk sekolah PAUD. ` +
          'Program, fasilitas, dan pendidik di sini adalah data contoh.',
        ogImage: imgRef(img.hero, `Beranda ${SITE} (demo)`),
      },
    },
    {
      _id: 'demo-homePage',
      _type: 'homePage',
      hero: {
        badge: 'Kelompok Bermain & TK · Usia 2–6 Tahun · DEMO',
        title: 'Cerita kecil hari ini, *ceria* yang tumbuh esok.',
        lede:
          `Di {site}, setiap hari adalah cerita baru: bermain, berkarya, dan berteman ` +
          'dalam lingkungan yang aman dan penuh kasih. Situs ini adalah demo — semua konten contoh.',
        primaryCta: 'Jadwalkan Kunjungan',
        secondaryCta: 'Lihat Program',
        cue: 'Pagi yang hangat dimulai dari sapaan pertama di gerbang.',
        scrollHint: 'Gulir untuk bercerita lebih jauh',
      },
      philosophy: {
        label: 'Filosofi Kami',
        title: 'Bermain adalah cara anak menulis ceritanya.',
        body:
          'Kami percaya anak belajar paling dalam ketika ia gembira. ' +
          '{site} merancang hari-hari yang penuh makna: cukup struktur untuk merasa aman, ' +
          'cukup bebas untuk *penasaran*.',
        quote: '“Anak yang bercerita hari ini, adalah anak yang berpikir esok hari.”',
        quoteAttribution: 'Tim Pendidik {site} (contoh)',
        pillars: [
          {
            _key: 'p1',
            icon: 'blocks',
            title: 'Belajar Lewat Bermain',
            description: 'Kurikulum berbasis permainan bermakna, bukan hafalan.',
            footnote: 'Contoh pilar',
          },
          {
            _key: 'p2',
            icon: 'heart',
            title: 'Dikenal & Disayangi',
            description: 'Setiap anak dipanggil namanya, dipahami ceritanya.',
            footnote: 'Contoh pilar',
          },
          {
            _key: 'p3',
            icon: 'sprout',
            title: 'Tumbuh Utuh',
            description: 'Motorik, bahasa, sosial, dan karakter berjalan beriringan.',
            footnote: 'Contoh pilar',
          },
        ],
      },
      profile: {
        label: 'Profil Sekolah',
        title: 'Sekolah contoh untuk *demonstrasi* platform.',
        body:
          '{site} adalah situs demo: menunjukkan bagaimana satu codebase ' +
          'melayani banyak sekolah dengan identitas, konten, dan data masing-masing.',
        image: imgRef(img.profile, `Suasana ${SITE} (ilustrasi demo)`),
        facts: [
          { _key: 'f1', value: 'DEMO', label: 'Status situs' },
          { _key: 'f2', value: '2026', label: 'Tahun contoh' },
          { _key: 'f3', value: '80', label: 'Siswa (angka contoh)' },
          { _key: 'f4', value: '12', label: 'Pendidik (angka contoh)' },
        ],
      },
      programs: {
        label: 'Program',
        title: 'Empat babak kecil yang saling menyambung.',
        body: 'Dari kelompok bermain sampai siap sekolah — tiap program adalah contoh tampilan.',
        scrollHint: 'Geser untuk melihat program',
        cardCta: 'Lihat detail',
        ctaTitle: 'Belum yakin program yang pas?',
        ctaBody: 'Ceritakan usia dan kebiasaan si kecil — kami bantu memilih.',
        ctaButton: 'Tanya via WhatsApp',
      },
      environment: {
        label: 'Lingkungan Belajar',
        title: 'Ruang yang dibuat setinggi mata anak.',
        body: 'Setiap sudut {site} dirancang agar anak berani mencoba. (Gambar ilustrasi demo.)',
        note: 'Foto pada situs demo adalah ilustrasi berwarna, bukan foto sekolah nyata.',
        items: [
          {
            _key: 'e1',
            icon: 'blocks',
            name: 'Ruang Bermain Utama',
            description: 'Area terbuka dengan balok, peran, dan stasiun karya.',
            image: imgRef(img.env1, 'Ilustrasi ruang bermain (demo)'),
          },
          {
            _key: 'e2',
            icon: 'tree',
            name: 'Taman & Halaman',
            description: 'Bermain luar ruang setiap hari, terpantau penuh.',
            image: imgRef(img.env2, 'Ilustrasi taman (demo)'),
          },
        ],
      },
      educators: {
        label: 'Tim Pendidik',
        title: 'Orang-orang di balik pagi yang hangat.',
        body: 'Semua profil pendidik di halaman ini adalah contoh untuk demo.',
      },
      safety: {
        label: 'Keamanan',
        title: 'Tenang menitipkan, *senang* menjemput.',
        lede: 'Standar keamanan yang sama untuk setiap anak, setiap hari.',
        items: [
          {
            _key: 's1',
            icon: 'door',
            title: 'Antar-jemput terpantau',
            description: 'Penjemput terdaftar; serah terima selalu tercatat.',
          },
          {
            _key: 's2',
            icon: 'camera',
            title: 'Area belajar terpantau',
            description: 'CCTV di ruang bersama (contoh deskripsi).',
          },
          {
            _key: 's3',
            icon: 'heart',
            title: 'Rasio guru–anak terjaga',
            description: 'Maksimal 1:8 pada kelompok bermain (contoh).',
          },
        ],
      },
      admission: {
        label: 'Admisi',
        title: 'Mulai dari sebuah kunjungan singkat.',
        body: 'Alur contoh pendaftaran — formulir di situs demo tidak menyimpan data.',
        steps: [
          { _key: 'a1', title: 'Isi formulir minat', description: 'Formulir demo — tidak ada data yang disimpan.' },
          { _key: 'a2', title: 'Kunjungan bersama si kecil', description: 'Lihat ruang, temui pendidik, coba bermain.' },
          { _key: 'a3', title: 'Lengkapi pendaftaran', description: 'Berkas contoh: akta, KK, dan foto anak.' },
        ],
        whatsappStep: {
          title: 'Sapa kami lewat WhatsApp',
          description: 'Kirim pesan contoh — admin akan membalas jadwal kunjungan.',
        },
        hoursLabel: 'Jam kunjungan',
        phoneLabel: 'Telepon',
        emailLabel: 'Email',
        addressLabel: 'Alamat',
        whatsappLabel: 'Chat WhatsApp',
        mapsLabel: 'Buka di Google Maps',
        emptyNote: 'Kontak belum tersedia — ini hanya contoh.',
        requirements: [
          'Fotokopi akta kelahiran (contoh)',
          'Fotokopi kartu keluarga (contoh)',
          'Pas foto anak 3x4 — 2 lembar (contoh)',
        ],
        scheduleNote: 'PPDB contoh dibuka sepanjang tahun ajaran.',
        feeNote: 'Biaya pada situs demo adalah angka ilustrasi, bukan tarif nyata.',
      },
      closing: {
        title: 'Cerita berikutnya bisa dimulai hari ini.',
        lede: 'Datang, lihat, dan rasakan sendiri pagi di {site}. (Demo)',
        primaryCta: 'Jadwalkan Kunjungan',
        whatsappCta: 'Tanya via WhatsApp',
      },
      whatsapp: {
        visitMessage: 'Halo {site}, saya ingin menjadwalkan kunjungan. (Pesan contoh)',
        contactMessage: 'Halo {site}, saya ingin bertanya tentang program. (Pesan contoh)',
      },
    },
    ...[
      {
        id: 'demo-program-kb',
        slug: 'kelompok-bermain',
        title: 'Kelompok Bermain (2–4 tahun)',
        shortDescription: 'Bermain terstruktur, lagu, sensorik, dan cerita pagi. Contoh program demo.',
        duration: '2 jam / hari',
        ageGroup: '2–4 tahun',
        schedule: 'Senin–Jumat, 08.00–10.00',
        fee: 'SPP ilustrasi Rp 250.000/bulan',
        features: ['Stasiun bermain harian', 'Cerita & lagu pagi', 'Laporan perkembangan berkala'],
        order: 1,
      },
      {
        id: 'demo-program-tka',
        slug: 'tk-a',
        title: 'TK A (4–5 tahun)',
        shortDescription: 'Pra-membaca lewat cerita, proyek kecil, dan kemandirian. Contoh program demo.',
        duration: '2,5 jam / hari',
        ageGroup: '4–5 tahun',
        schedule: 'Senin–Jumat, 08.00–10.30',
        fee: 'SPP ilustrasi Rp 300.000/bulan',
        features: ['Proyek mini mingguan', 'Pra-literasi bermakna', 'Kegiatan luar ruang'],
        order: 2,
      },
      {
        id: 'demo-program-tkb',
        slug: 'tk-b',
        title: 'TK B (5–6 tahun)',
        shortDescription: 'Kesiapan sekolah: fokus, kerja sama, dan rasa percaya diri. Contoh program demo.',
        duration: '3 jam / hari',
        ageGroup: '5–6 tahun',
        schedule: 'Senin–Jumat, 08.00–11.00',
        fee: 'SPP ilustrasi Rp 325.000/bulan',
        features: ['Proyek kelompok', 'Panggung cerita', 'Simulasi hari sekolah'],
        order: 3,
      },
    ].map((p) => ({
      _id: p.id,
      _type: 'program',
      title: p.title,
      slug: { _type: 'slug', current: p.slug },
      shortDescription: p.shortDescription,
      fullDescription: [
        {
          _type: 'block',
          _key: `${p.id}-b1`,
          style: 'normal',
          markDefs: [],
          children: [
            {
              _type: 'span',
              _key: `${p.id}-s1`,
              text: `${p.shortDescription} Seluruh detail program ini adalah contoh untuk keperluan demo.`,
              marks: [],
            },
          ],
        },
      ],
      thumbnail: imgRef(img.hero, `Ilustrasi ${p.title} (demo)`),
      duration: p.duration,
      ageGroup: p.ageGroup,
      features: p.features,
      schedule: p.schedule,
      fee: p.fee,
      requirements: ['Fotokopi akta (contoh)', 'Pas foto anak (contoh)'],
      isActive: true,
      order: p.order,
    })),
    ...[
      ['demo-fac-aula', 'aula-serbaguna', 'Aula Serbaguna', true, 1, 'Ruang berkumpul untuk panggung cerita dan acara orang tua.'],
      ['demo-fac-perpus', 'perpustakaan-mini', 'Perpustakaan Mini', false, 2, 'Sudut baca dengan buku bergilir tiap pekan.'],
      ['demo-fac-taman', 'taman-bermain', 'Taman Bermain', false, 3, 'Area luar ruang dengan permainan fisik yang aman.'],
      ['demo-fac-kelas', 'kelas-tematik', 'Kelas Tematik', false, 4, 'Ruang kelas dengan sudut peran dan stasiun karya.'],
    ].map(([id, slug, name, cctv, order, desc]) => ({
      _id: id,
      _type: 'facility',
      name,
      slug: { _type: 'slug', current: slug },
      description: [
        {
          _type: 'block',
          _key: `${id}-b1`,
          style: 'normal',
          markDefs: [],
          children: [
            { _type: 'span', _key: `${id}-s1`, text: `${desc} (Contoh fasilitas demo.)`, marks: [] },
          ],
        },
      ],
      thumbnail: imgRef(img.env1, `Ilustrasi ${name} (demo)`),
      gallery: [],
      features: ['Ilustrasi demo', 'Contoh fasilitas'],
      hasCctv: cctv,
      order,
    })),
    ...[
      ['demo-teacher-1', 'rina-wulandari', 'Rina Wulandari, S.Pd', 'Kepala Sekolah (contoh)', img.t1, 1],
      ['demo-teacher-2', 'dewi-lesmana', 'Dewi Lesmana, S.Pd', 'Guru Kelompok Bermain (contoh)', img.t2, 2],
      ['demo-teacher-3', 'sari-nugroho', 'Sari Nugroho, S.Pd', 'Guru TK A (contoh)', img.t3, 3],
      ['demo-teacher-4', 'maya-pratiwi', 'Maya Pratiwi, S.Pd', 'Guru TK B (contoh)', img.t4, 4],
    ].map(([id, slug, name, role, photo, order]) => ({
      _id: id,
      _type: 'teacher',
      name,
      slug: { _type: 'slug', current: slug },
      role,
      bio: [
        {
          _type: 'block',
          _key: `${id}-b1`,
          style: 'normal',
          markDefs: [],
          children: [
            {
              _type: 'span',
              _key: `${id}-s1`,
              text: 'Profil pendidik contoh untuk situs demo — bukan orang nyata.',
              marks: [],
            },
          ],
        },
      ],
      photo: imgRef(photo, `Potret ${name} (ilustrasi demo)`),
      education: ['S1 Pendidikan Anak Usia Dini (contoh)'],
      experience: ['8 tahun mengajar PAUD (contoh)'],
      specialties: ['Bermain bermakna', 'Pra-literasi'],
      socialMedia: {},
      provenance: 'contoh',
      order,
    })),
  ]

  console.log(`menulis ${docs.length} dokumen demo…`)
  const res = await mutate(docs.map((doc) => ({ createOrReplace: doc })))
  console.log(`selesai — ${res.results?.length ?? docs.length} dokumen diterapkan ke ${DATASET}@${PROJECT}`)
}

await main()
