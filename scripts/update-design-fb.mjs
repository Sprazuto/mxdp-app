/* Owner design feedback (2026-12-16):
 * 1. Wordmark shows "Zakiyatul Athfal" (drop the "KB" prefix; legal name stays
 *    in registry facts like NPSN).
 * 2. Tagline reflects the full range: "Montessori sampai Siap SD".
 * 3/4. Environment & safety sections lose every "(Ilustrasi)"/"contoh" label
 *    and gain the common PAUD items the owner asked to display (antar-jemput,
 *    CCTV, sanitasi, laporan harian) — neutral editorial, no certifications.
 * Backup before this run: _backups/.../sanity-dataset-20261216-pre-design-fb.json
 * Run: node scripts/update-design-fb.mjs */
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

const envItem = (key, icon, name, description) => ({
  _key: key, _type: 'object', icon, name, description,
})
const safeItem = (key, icon, title, description) => ({
  _key: key, _type: 'object', icon, title, description,
})

const mutations = [
  {
    patch: {
      id: 'siteSettings',
      set: {
        siteName: 'Zakiyatul Athfal',
        tagline: 'Montessori sampai Siap SD',
        'seo.defaultTitle':
          'Zakiyatul Athfal \u2014 Montessori sampai Siap SD, Pacet, Kab. Bandung',
      },
    },
  },
  {
    patch: {
      id: 'homePage',
      set: {
        'environment.label': 'Lingkungan Belajar',
        'environment.body':
          'Setiap sudut dirancang untuk anak \u2014 terang, aman, dan mudah dijangkau tangan-tangan kecil.',
        'environment.note':
          'Setiap ruang dirawat setiap hari agar selalu siap menyambut anak.',
        'environment.items': [
          envItem('11335e54de5a', 'sun', 'Ruang Kelas Cerah',
            'Kelas terang dengan sudut-sudut aktivitas setinggi mata dan jangkauan anak.'),
          envItem('952cd74f38b0', 'tree', 'Taman Bermain Luar',
            'Area bermain terbuka dengan permukaan empuk untuk eksplorasi aman.'),
          envItem('1e3876245e70', 'book', 'Pojok Baca & Cerita',
            'Buku cerita bergambar dan waktu bercerita harian untuk menumbuhkan cinta literasi.'),
          envItem('1a3e001cc280', 'palette', 'Studio Seni & Kreasi',
            'Meja karya untuk warna, tekstur, dan proyek-proyek tangan kecil.'),
          envItem('envblok01', 'blocks', 'Sudut Balok & Mainan Edukasi',
            'Balok, puzzle, dan alat permainan edukatif untuk motorik halus dan imajinasi.'),
          envItem('envmakan01', 'utensils', 'Sudut Makan Bersama',
            'Waktu makan dan bekal bersama yang melatih kemandirian dan kebiasaan baik.'),
          envItem('envtoilet01', 'droplets', 'Toilet & Sanitasi Anak',
            'Toilet ramah anak yang mudah dijangkau dan dijaga kebersihannya.'),
          envItem('envistirahat01', 'heart', 'Area Istirahat',
            'Sudut tenang untuk rehat dan tidur siang di tengah hari yang aktif.'),
        ],
        'safety.label': 'Keamanan & Perawatan',
        'safety.lede':
          'Titik-titik perhatian harian kami \u2014 dirancang agar setiap anak terlihat, terlindungi, dan orang tua selalu tahu kabarnya.',
        'safety.items': [
          safeItem('1b00ae421368', 'door', 'Gerbang & antar-jemput terpantau',
            'Kedatangan dan kepulangan dicatat; anak hanya diserahkan kepada pendamping yang dikenali.'),
          safeItem('6bcab42a525e', 'camera', 'Pengawasan CCTV',
            'Area utama sekolah terpantau kamera sepanjang hari.'),
          safeItem('e059a316a922', 'shapes', 'Peralatan ramah anak',
            'Mainan dan peralatan dipilih ramah anak serta diperiksa berkala.'),
          safeItem('320826351dca', 'baby', 'Kelompok belajar kecil',
            'Kelompok kelas kecil sehingga setiap anak terlihat dan terdengar.'),
          safeItem('f54dff1a627a', 'sparkles', 'Bersih & higienis setiap hari',
            'Ruang dan alat bermain dibersihkan setiap hari sebelum anak tiba.'),
          safeItem('saflaporan01', 'book', 'Laporan kegiatan untuk orang tua',
            'Orang tua menerima kabar kegiatan dan perkembangan anak secara rutin.'),
          safeItem('safp3k01', 'heart', 'P3K & pertolongan pertama',
            'Perlengkapan P3K tersedia dan guru siaga memberi pertolongan pertama.'),
        ],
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
