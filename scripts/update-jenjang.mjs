/* One-off content correction: owner confirmed the school runs a full PAUD
 * range (Montessori/early years -> SD-readiness), not KB-only. Patches the
 * three existing program docs, adds a Montessori doc, and updates homePage /
 * siteSettings copy. No fees, schedules, or curriculum specifics are invented;
 * neutral level names follow common Indonesian PAUD conventions since public
 * registries only record bentuk "KB". Run: node scripts/update-jenjang.mjs */
import { readFileSync } from 'node:fs'

const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8')
    .split('\n')
    .filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => {
      const i = l.indexOf('=')
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()]
    })
)
const PID = env.NEXT_PUBLIC_SANITY_PROJECT_ID
const DS = env.NEXT_PUBLIC_SANITY_DATASET
const TOKEN = env.SANITY_API_TOKEN
if (!PID || !DS || !TOKEN) throw new Error('missing sanity env')
const API = `https://${PID}.api.sanity.io/v2024-01-01/data`

const block = (key, text) => ({
  _key: key,
  _type: 'block',
  children: [{ _key: `${key}s`, _type: 'span', marks: [], text }],
  markDefs: [],
  style: 'normal',
})

const mutations = [
  // --- Programs: full jenjang range, all active --------------------------
  {
    createOrReplace: {
      _id: 'program-montessori',
      _type: 'program',
      title: 'Montessori',
      slug: { _type: 'slug', current: 'montessori' },
      ageGroup: 'Usia Dini',
      shortDescription:
        'Jenjang paling awal untuk anak usia dini — eksplorasi sensorik, aktivitas kehidupan praktis, dan kemandirian dalam suasana tenang.',
      fullDescription: [
        block(
          'm01desc',
          'Jenjang Montessori di KB Zakiyatul Athfal adalah langkah pertama dalam rangkaian program sekolah — anak-anak usia dini berlatih kemandirian melalui aktivitas kehidupan praktis dan eksplorasi sensorik dalam suasana yang tenang. Rincian kegiatan pada halaman ini bersifat gambaran umum — informasi resmi sekolah dapat ditanyakan langsung saat kunjungan.'
        ),
      ],
      duration: '1 Tahun Akademik',
      features: [
        'Aktivitas kehidupan praktis',
        'Eksplorasi sensorik & motorik',
        'Kemandirian dalam rutinitas tenang',
        'Sosialisasi dalam kelompok kecil',
      ],
      isActive: true,
      order: 1,
    },
  },
  {
    patch: {
      id: 'program-contoh-kelompok-bermain',
      set: {
        order: 2,
        ageGroup: '2\u20134 Tahun',
      },
    },
  },
  {
    patch: {
      id: 'program-contoh-tk-a',
      set: {
        title: 'TK A \u2014 Kelompok A',
        slug: { _type: 'slug', current: 'tk-a' },
        ageGroup: '4\u20135 Tahun',
        duration: '1 Tahun Akademik',
        shortDescription:
          'Kelompok A untuk anak usia 4\u20135 tahun — pembelajaran tematik, proyek sederhana, dan bermain bermakna.',
        fullDescription: [
          block(
            'ta01desc',
            'Jenjang Kelompok A (TK A) di KB Zakiyatul Athfal mendampingi anak usia 4\u20135 tahun melalui pembelajaran tematik, proyek sederhana, dan bermain bermakna. Rincian kegiatan pada halaman ini bersifat gambaran umum — informasi resmi sekolah dapat ditanyakan langsung saat kunjungan.'
          ),
        ],
        isActive: true,
        order: 3,
      },
    },
  },
  {
    patch: {
      id: 'program-contoh-tk-b',
      set: {
        title: 'TK B \u2014 Kelompok B',
        slug: { _type: 'slug', current: 'tk-b' },
        ageGroup: '5\u20136 Tahun',
        duration: '1 Tahun Akademik',
        shortDescription:
          'Kelompok B untuk anak usia 5\u20136 tahun — jenjang akhir yang mempersiapkan kesiapan anak masuk sekolah dasar.',
        fullDescription: [
          block(
            'tb01desc',
            'Jenjang Kelompok B (TK B) di KB Zakiyatul Athfal adalah jenjang akhir untuk anak usia 5\u20136 tahun, mempersiapkan kesiapan anak memasuki sekolah dasar. Rincian kegiatan pada halaman ini bersifat gambaran umum — informasi resmi sekolah dapat ditanyakan langsung saat kunjungan.'
          ),
        ],
        isActive: true,
        order: 4,
      },
    },
  },
  // --- Home page copy: reflect the full range ----------------------------
  {
    patch: {
      id: 'homePage',
      set: {
        'hero.badge': 'Pendidikan Anak Usia Dini \u00b7 Pacet, Kab. Bandung',
        'hero.lede':
          '{site} adalah lembaga pendidikan anak usia dini di Perum Bumi Padma, Kec. Pacet, Kab. Bandung \u2014 tempat rasa ingin tahu dijaga, tangan kecil sibuk berkarya, dan setiap anak dipanggil namanya.',
        'programs.body':
          '{site} membuka jenjang pendidikan anak usia dini yang berkesinambungan \u2014 dari Montessori hingga kelas persiapan masuk sekolah dasar. Kartu di samping merangkum gambaran umum tiap jenjang \u2014 rincian program mengikuti informasi resmi sekolah.',
      },
    },
  },
  // --- Site settings: tagline + descriptions + SEO -----------------------
  {
    patch: {
      id: 'siteSettings',
      set: {
        tagline: 'Pendidikan Anak Usia Dini',
        siteDescription:
          'Lembaga pendidikan anak usia dini swasta di Desa Cipeujeuh, Kec. Pacet, Kab. Bandung \u2014 jenjang dari Montessori hingga persiapan masuk sekolah dasar. Terdaftar dengan NPSN 70010575; akreditasi B menurut data Sekolah Kita Kemendikdasmen.',
        'seo.defaultTitle':
          'KB Zakiyatul Athfal \u2014 Pendidikan Anak Usia Dini di Pacet, Kab. Bandung',
        'seo.defaultDescription':
          'Lembaga pendidikan anak usia dini swasta di Desa Cipeujeuh, Kec. Pacet, Kab. Bandung \u2014 jenjang dari Montessori hingga persiapan masuk sekolah dasar. Terdaftar dengan NPSN 70010575; akreditasi B menurut data Sekolah Kita Kemendikdasmen.',
      },
    },
  },
]

const res = await fetch(`${API}/mutate/${DS}?returnIds=true`, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    authorization: `Bearer ${TOKEN}`,
  },
  body: JSON.stringify({ mutations }),
})
const out = await res.json()
if (!res.ok) {
  console.error(JSON.stringify(out).slice(0, 2000))
  process.exit(1)
}
console.log('mutated:', JSON.stringify(out.results?.map((r) => r.id)))
