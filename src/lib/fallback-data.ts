import { Program, Teacher } from '@/types'
import { SanityImage } from '@/lib/sanity/client'
import { SanityBlockContent } from '@/types'

const placeholderImage: SanityImage = {
  _type: 'image',
  asset: {
    _ref: 'placeholder',
    _type: 'reference',
  },
  alt: 'Placeholder image',
}

const createBlockContent = (text: string): SanityBlockContent => ({
  _type: 'array',
  _ref: undefined,
  blocks: [
    {
      _type: 'block',
      children: [{ _type: 'span', text }],
    },
  ],
})

export const programsFallback: Program[] = [
  {
    _id: 'program-1',
    title: 'Toddler Class',
    slug: { current: 'toddler-class' },
    shortDescription: 'Program bermain terpandu untuk anak usia 1-3 tahun yang menstimulasi motorik, sensorik, dan bahasa awal.',
    fullDescription: createBlockContent('Toddler Class dirancang untuk anak usia 1-3 tahun untuk mendukung perkembangan motorik kasar, motorik halus, kognitif, bahasa, serta sosial-emosional melalui kegiatan bermain yang terstruktur dan menyenangkan. Anak belajar sambil bermain di lingkungan yang nyaman dan stimulatif.'),
    thumbnail: placeholderImage,
    duration: '1 Tahun Akademik',
    ageGroup: '1-3 Tahun',
    features: [
      'Stimulasi sensorik & motorik',
      'Pengembangan bahasa awal',
      'Kemandirian dasar (makan, toilet training)',
      'Sosialisasi dengan sebaya',
      'Musik & gerak',
      'Bermain aktif terpandu',
    ],
    isActive: true,
    order: 1,
  },
  {
    _id: 'program-2',
    title: 'Playgroup',
    slug: { current: 'playgroup' },
    shortDescription: 'Program persiapan sekolah untuk anak usia 2-4 tahun dengan fokus pada kemandirian, sosialisasi, dan kognitif dasar.',
    fullDescription: createBlockContent('Playgroup menawarkan lingkungan belajar yang menghargai perkembangan unik setiap anak. Kegiatan dirancang seputar bermain bermakna, rutinitas harian, bermain peran, seni, cerita, dan eksplorasi sederhana untuk membangun fondasi karakter dan rasa ingin tahu.'),
    thumbnail: placeholderImage,
    duration: '1 Tahun Akademik',
    ageGroup: '2-4 Tahun',
    features: [
      'Kemandirian & rutinitas harian',
      'Pengenalan huruf & angka (pre-literacy)',
      'Seni, musik & gerak',
      'Eksperimen & karya sederhana',
      'Bermain peran & imajinasi',
      'Karakter building (sharing, queueing, empathy)',
    ],
    isActive: true,
    order: 2,
  },
  {
    _id: 'program-3',
    title: 'TK A (Kelompok A)',
    slug: { current: 'tk-a' },
    shortDescription: 'Program Pendidikan Anak Usia Dini tingkat pertama untuk anak usia 4-5 tahun dengan pembelajaran tematik dan bermain bermakna.',
    fullDescription: createBlockContent('TK A mencakup enam area perkembangan anak usia dini: nilai agama & moral, fisik-motorik, kognitif, bahasa, sosial-emosional, dan seni. Kegiatan proyek sederhana memberi ruang bagi anak untuk mengeksplorasi topik yang menarik bagi mereka sambil berlatih berpikir, berkarya, dan bekerja sama.'),
    thumbnail: placeholderImage,
    duration: '1 Tahun Akademik',
    ageGroup: '4-5 Tahun',
    features: [
      'Literasi & numerasi awal',
      'Proyek & karya sederhana',
      'Karakter & nilai moral',
      'Kebiasaan & rutinitas kelas',
      'Bermain logika & eksperimen sederhana',
      'Kegiatan seni & gerak',
    ],
    isActive: true,
    order: 3,
  },
  {
    _id: 'program-4',
    title: 'TK B (Kelompok B)',
    slug: { current: 'tk-b' },
    shortDescription: 'Program persiapan sekolah dasar untuk anak usia 5-6 tahun dengan fokus kesiapan akademik & sosial-emosional.',
    fullDescription: createBlockContent('TK B adalah tahap persiapan sebelum anak memasuki SD. Program difokuskan pada kesiapan membaca, menulis, berhitung, serta kematangan sosial-emosional untuk membantu anak bertransisi ke sekolah dasar dengan percaya diri dan antusias.'),
    thumbnail: placeholderImage,
    duration: '1 Tahun Akademik',
    ageGroup: '5-6 Tahun',
    features: [
      'Persiapan membaca, menulis & berhitung',
      'Kebiasaan belajar & kemandirian',
      'Karakter & percaya diri',
      'Bermain logika & pemecahan masalah',
      'Orientasi transisi ke SD',
      'Catatan perkembangan anak',
    ],
    isActive: true,
    order: 4,
  },
]

export const teachersFallback: Teacher[] = [
  {
    _id: 'teacher-toddler',
    name: 'Pendidik Toddler Class',
    slug: { current: 'pendidik-toddler-class' },
    role: 'Pendamping kelompok usia 1–3 tahun',
    bio: createBlockContent('Profil dan kualifikasi tim pendidik dibagikan kepada orang tua saat kunjungan sekolah.'),
    photo: placeholderImage,
    education: [],
    experience: [],
    specialties: [
      'Motorik & sensorik',
      'Bahasa awal',
      'Sosial-emosional',
    ],
    order: 1,
  },
  {
    _id: 'teacher-playgroup',
    name: 'Pendidik Playgroup',
    slug: { current: 'pendidik-playgroup' },
    role: 'Pendamping kelompok usia 2–4 tahun',
    bio: createBlockContent('Profil dan kualifikasi tim pendidik dibagikan kepada orang tua saat kunjungan sekolah.'),
    photo: placeholderImage,
    education: [],
    experience: [],
    specialties: [
      'Kemandirian & rutinitas',
      'Pre-literasi',
      'Bermain peran & seni',
    ],
    order: 2,
  },
  {
    _id: 'teacher-tk-a',
    name: 'Pendidik TK A',
    slug: { current: 'pendidik-tk-a' },
    role: 'Pendamping kelompok usia 4–5 tahun',
    bio: createBlockContent('Profil dan kualifikasi tim pendidik dibagikan kepada orang tua saat kunjungan sekolah.'),
    photo: placeholderImage,
    education: [],
    experience: [],
    specialties: [
      'Literasi & numerasi awal',
      'Proyek tematik',
      'Sosial-emosional',
    ],
    order: 3,
  },
  {
    _id: 'teacher-tk-b',
    name: 'Pendidik TK B',
    slug: { current: 'pendidik-tk-b' },
    role: 'Pendamping kelompok usia 5–6 tahun',
    bio: createBlockContent('Profil dan kualifikasi tim pendidik dibagikan kepada orang tua saat kunjungan sekolah.'),
    photo: placeholderImage,
    education: [],
    experience: [],
    specialties: [
      'Kesiapan calistung',
      'Kemandirian belajar',
      'Transisi ke SD',
    ],
    order: 4,
  },
]
