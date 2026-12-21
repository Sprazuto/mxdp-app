import { isHomeIconKey } from './icons.ts'
import type { HomeIconKey } from './icons.ts'
import type {
  HomeEnvironmentItem,
  HomePage,
  HomePageEnvironmentItem,
  HomePageContent,
  HomePagePillarItem,
  HomePageProfile,
  HomePageSafetyItem,
  HomePageStep,
  HomePillar,
  HomeProfileFact,
  HomeSafetyItem,
  HomeStep,
  Program,
  SanityBlockContent,
  Teacher,
} from '@/types'
import type { SanityImage } from '@/lib/sanity/client'

/* Generic homepage copy — neutral PAUD/TK defaults that are not specific to
   one school. `{site}` is replaced with the site name at render time, `*teks*`
   marks <em> emphasis. Deliberately free of unverifiable claims (kurikulum
   names, certifications, hardware) — those belong to each school's CMS
   document, not the template. */
export const HOME_PAGE_DEFAULTS: HomePageContent = {
  hero: {
    badge: 'Kelompok Bermain & TK · Usia 1–6 Tahun',
    title: 'Hari-hari kecil yang tumbuh menjadi *besar.*',
    lede:
      '{site} adalah taman bermain-belajar yang hangat untuk batita dan anak ' +
      'TK — tempat rasa ingin tahu dijaga, tangan kecil sibuk berkarya, dan ' +
      'setiap anak dipanggil namanya.',
    primaryCta: 'Jadwalkan Kunjungan',
    secondaryCta: 'Jelajahi Program',
    cue: 'Bukan sekadar sekolah — *pagi pertama* dari ribuan pagi penuh tumbuh.',
    scrollHint: 'Gulir untuk menjelajah',
  },
  philosophy: {
    label: 'Filosofi Kami',
    title: 'Bermain adalah pekerjaan paling serius di dunia anak.',
    body:
      'Di {site}, belajar tidak duduk diam. Anak berhitung saat menyusun ' +
      'balok, bercerita saat bermain peran, dan belajar sabar saat menunggu ' +
      'giliran ayunan. Pembelajaran kami memadukan pendekatan *learning ' +
      'through play* dengan rutinitas yang menenangkan — karena fondasi ' +
      'terbaik dibangun dengan gembira.',
    quote:
      '“Anak yang bermain dengan sungguh-sungguh sedang belajar paling dalam.”',
    quoteAttribution: 'Cara kami melihat anak di {site}',
    pillars: [
      {
        icon: 'blocks',
        title: 'Belajar Lewat Bermain',
        description:
          'Proyek, permainan bermakna, dan eksplorasi yang menumbuhkan ' +
          'berpikir kritis, bahasa, dan imajinasi — bukan hafalan.',
        footnote: 'Berbasis proyek',
      },
      {
        icon: 'heart',
        title: 'Dikenal & Disayangi',
        description:
          'Kelompok kecil dengan perhatian penuh — setiap anak dipahami cara ' +
          'belajarnya, bukan dipaksa menjadi sama.',
        footnote: 'Bimbingan individual',
      },
      {
        icon: 'sprout',
        title: 'Tumbuh Utuh',
        description:
          'Motorik, kognitif, bahasa, sosial-emosional, seni, dan nilai moral ' +
          'dirawat bersama — tidak ada yang tertinggal.',
        footnote: 'Enam area perkembangan',
      },
    ],
  },
  /* The profile section only exists once a school publishes real facts; the
     template renders nothing for it. */
  profile: null,
  programs: {
    label: 'Program Per Usia',
    title: 'Satu perjalanan, empat babak kecil.',
    body:
      'Setiap kelompok usia punya ritme, ruang, dan tantangannya sendiri. ' +
      'Temukan babak yang pas untuk anak Anda.',
    scrollHint: 'Gulir untuk menggeser',
    cardCta: 'Tanyakan program ini',
    ctaTitle: 'Ragu memilih?',
    ctaBody:
      'Ceritakan usia dan kebiasaan anak Anda — kami bantu memetakan program ' +
      'yang paling pas.',
    ctaButton: 'Ceritakan anak Anda',
  },
  environment: {
    label: 'Lingkungan Belajar',
    title: 'Ruang yang dibuat setinggi mata anak.',
    body:
      'Setiap sudut {site} dirancang untuk ukuran, ritme, dan rasa ingin tahu ' +
      'anak — terang, hangat, dan mudah diawasi guru.',
    note:
      'Foto dan dokumentasi fasilitas terbaru kami bagikan langsung saat ' +
      'kunjungan sekolah — datang dan lihat sendiri.',
    items: [
      {
        icon: 'sun',
        name: 'Ruang Kelas Cerah',
        description:
          'Kelas terang dengan sudut-sudut aktivitas yang dirancang setinggi ' +
          'mata dan jangkauan anak.',
      },
      {
        icon: 'tree',
        name: 'Taman Bermain Luar',
        description:
          'Area bermain terbuka dengan permukaan empuk dan peralatan yang ' +
          'dirawat untuk eksplorasi aman.',
      },
      {
        icon: 'book',
        name: 'Pojok Baca & Cerita',
        description:
          'Koleksi buku cerita bergambar dan waktu bercerita harian yang ' +
          'menumbuhkan cinta literasi.',
      },
      {
        icon: 'palette',
        name: 'Studio Seni & Kreasi',
        description:
          'Meja karya untuk warna, tekstur, eksperimen sederhana, dan ' +
          'proyek-proyek tangan kecil.',
      },
      {
        icon: 'droplets',
        name: 'Kamar Kecil Ramah Anak',
        description:
          'Fasilitas bersih berukuran anak yang mendukung kemandirian dan ' +
          'rutinitas sehat.',
      },
      {
        icon: 'utensils',
        name: 'Area Makan Bersama',
        description:
          'Waktu makan dan camilan bersama yang melatih tata krama, mandiri, ' +
          'dan berbagi.',
      },
    ],
  },
  educators: {
    label: 'Tim Pendidik',
    title: 'Orang-orang di balik pagi yang hangat.',
    body:
      'Guru yang tahu bahwa pelajaran paling penting di usia dini adalah ' +
      'merasa aman, berani mencoba, dan disayangi.',
  },
  safety: {
    label: 'Keamanan & Perawatan',
    title: 'Tenang menitipkan, *senang* menjemput.',
    lede:
      'Kepercayaan Anda adalah hal paling serius yang kami jaga — lewat ' +
      'rutinitas kecil yang dilakukan teliti setiap hari.',
    items: [
      {
        icon: 'door',
        title: 'Gerbang & antar-jemput terpantau',
        description:
          'Kedatangan dan kepulangan dicatat; anak hanya diserahkan kepada ' +
          'pendamping yang dikenali.',
      },
      {
        icon: 'camera',
        title: 'Area belajar & bermain terpantau',
        description:
          'Sudut-sudut utama sekolah mudah diawasi sepanjang hari untuk ' +
          'ketenangan orang tua dan guru.',
      },
      {
        icon: 'shapes',
        title: 'Peralatan bermain sesuai standar',
        description:
          'Mainan dan peralatan dipilih ramah anak serta dirawat dan ' +
          'diperiksa secara berkala.',
      },
      {
        icon: 'baby',
        title: 'Rasio guru–anak terjaga',
        description:
          'Kelompok kelas kecil sehingga setiap anak benar-benar terlihat, ' +
          'terdengar, dan terjaga.',
      },
      {
        icon: 'sparkles',
        title: 'Bersih & higienis setiap hari',
        description:
          'Ruang, alat bermain, dan area makan dibersihkan setiap hari ' +
          'sebelum anak tiba.',
      },
      {
        icon: 'heart',
        title: 'Komunikasi terbuka dengan orang tua',
        description:
          'Guru mudah dihubungi dan kabar perkembangan anak dibagikan ' +
          'secara rutin.',
      },
    ],
  },
  admission: {
    label: 'Admisi & Kunjungan',
    title: 'Mulai dari sebuah kunjungan singkat.',
    body:
      'Cara terbaik mengenal sekolah adalah datang langsung. Empat langkah ' +
      'kecil ini membawa anak Anda ke hari pertamanya.',
    steps: [
      {
        title: 'Isi formulir kunjungan',
        description:
          'Ceritakan nama dan usia anak Anda lewat formulir di samping.',
      },
      {
        title: 'Kunjungi sekolah bersama si kecil',
        description:
          'Lihat ruang belajar, bertemu guru, dan biarkan anak mencoba ' +
          'suasana kelas.',
      },
      {
        title: 'Lengkapi pendaftaran',
        description:
          'Formulir singkat, lalu tim kami menghubungi Anda untuk verifikasi.',
      },
      {
        title: 'Hari pertama yang hangat',
        description:
          'Masa orientasi lembut — anak beradaptasi dengan tenang, orang ' +
          'tua tenang.',
      },
    ],
    whatsappStep: {
      title: 'Isi formulir atau sapa kami',
      description:
        'Ceritakan nama dan usia anak Anda — lewat formulir di samping atau ' +
        'WhatsApp.',
    },
    hoursLabel: 'Jam kunjungan',
    phoneLabel: 'Telepon',
    emailLabel: 'Email',
    addressLabel: 'Alamat',
    whatsappLabel: 'Sapa via WhatsApp',
    mapsLabel: 'Buka di Google Maps',
    emptyNote:
      'Sampaikan lewat formulir kunjungan di samping — kami segera ' +
      'menghubungi Anda.',
    requirements: [],
    scheduleNote: null,
    feeNote: null,
  },
  closing: {
    title: 'Pagi yang baik untuk memulai.',
    lede:
      'Datang, lihat langsung, dan biarkan si kecil yang memutuskan — ' +
      'biasanya mereka tahu lebih dulu.',
    primaryCta: 'Jadwalkan Kunjungan',
    whatsappCta: 'WhatsApp Kami',
  },
  whatsapp: {
    visitMessage:
      'Halo {site}, saya ingin menjadwalkan kunjungan sekolah untuk anak saya.',
    contactMessage:
      'Halo {site}, saya ingin bertanya tentang program dan pendaftaran.',
  },
}

const nonEmpty = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

const pick = (value: string | null | undefined, fallback: string): string =>
  nonEmpty(value) ?? fallback

const iconOr = (
  value: string | null | undefined,
  fallback: HomeIconKey
): HomeIconKey => {
  const trimmed = nonEmpty(value)
  return isHomeIconKey(trimmed) ? trimmed : fallback
}

const hasText = (...values: Array<string | null | undefined>): boolean =>
  values.some((v) => nonEmpty(v))

/* A non-empty CMS array replaces the default list outright; each item still
   falls back per-field to the default at the same position, and items with no
   text at all are dropped. */
function mergeItems<C, D>(
  cmsItems: C[] | null | undefined,
  defaults: D[],
  isEmpty: (item: C) => boolean,
  map: (item: C, fallback: D | undefined) => D
): D[] {
  if (!cmsItems?.length) return defaults
  const merged = cmsItems
    .filter((item) => !isEmpty(item))
    .map((item, i) => map(item, defaults[i]))
  return merged.length ? merged : defaults
}

/* The optional profile section resolves to null until the CMS object carries
   at least one real piece of content — so resolveHomePage(null) stays
   identical to HOME_PAGE_DEFAULTS. */
function resolveProfile(
  p: HomePageProfile | null | undefined
): HomePageContent['profile'] {
  if (!p) return null
  const profile = {
    label: nonEmpty(p.label) ?? '',
    title: nonEmpty(p.title) ?? '',
    body: nonEmpty(p.body) ?? '',
    image: p.image ?? null,
    facts: (p.facts ?? [])
      .map((f): HomeProfileFact => ({
        value: nonEmpty(f?.value) ?? '',
        label: nonEmpty(f?.label) ?? '',
      }))
      .filter((f) => f.value && f.label),
  }
  const hasContent =
    hasText(profile.label, profile.title, profile.body) ||
    profile.image ||
    profile.facts.length
  return hasContent ? profile : null
}

/* CMS homePage wins for every field it provides; blank or missing values fall
   back to HOME_PAGE_DEFAULTS. Pure on purpose — the page interpolates {site}
   and emphasis markers at render time. */
export function resolveHomePage(cms: HomePage | null | undefined): HomePageContent {
  const d = HOME_PAGE_DEFAULTS
  return {
    hero: {
      badge: pick(cms?.hero?.badge, d.hero.badge),
      title: pick(cms?.hero?.title, d.hero.title),
      lede: pick(cms?.hero?.lede, d.hero.lede),
      primaryCta: pick(cms?.hero?.primaryCta, d.hero.primaryCta),
      secondaryCta: pick(cms?.hero?.secondaryCta, d.hero.secondaryCta),
      cue: pick(cms?.hero?.cue, d.hero.cue),
      scrollHint: pick(cms?.hero?.scrollHint, d.hero.scrollHint),
    },
    philosophy: {
      label: pick(cms?.philosophy?.label, d.philosophy.label),
      title: pick(cms?.philosophy?.title, d.philosophy.title),
      body: pick(cms?.philosophy?.body, d.philosophy.body),
      quote: pick(cms?.philosophy?.quote, d.philosophy.quote),
      quoteAttribution: pick(
        cms?.philosophy?.quoteAttribution,
        d.philosophy.quoteAttribution
      ),
      pillars: mergeItems<HomePagePillarItem, HomePillar>(
        cms?.philosophy?.pillars,
        d.philosophy.pillars,
        (it) => !hasText(it.icon, it.title, it.description, it.footnote),
        (it, fb) => ({
          icon: iconOr(it.icon, fb?.icon ?? 'blocks'),
          title: pick(it.title, fb?.title ?? ''),
          description: pick(it.description, fb?.description ?? ''),
          footnote: pick(it.footnote, fb?.footnote ?? ''),
        })
      ),
    },
    profile: resolveProfile(cms?.profile),
    programs: {
      label: pick(cms?.programs?.label, d.programs.label),
      title: pick(cms?.programs?.title, d.programs.title),
      body: pick(cms?.programs?.body, d.programs.body),
      scrollHint: pick(cms?.programs?.scrollHint, d.programs.scrollHint),
      cardCta: pick(cms?.programs?.cardCta, d.programs.cardCta),
      ctaTitle: pick(cms?.programs?.ctaTitle, d.programs.ctaTitle),
      ctaBody: pick(cms?.programs?.ctaBody, d.programs.ctaBody),
      ctaButton: pick(cms?.programs?.ctaButton, d.programs.ctaButton),
    },
    environment: {
      label: pick(cms?.environment?.label, d.environment.label),
      title: pick(cms?.environment?.title, d.environment.title),
      body: pick(cms?.environment?.body, d.environment.body),
      note: pick(cms?.environment?.note, d.environment.note),
      items: mergeItems<HomePageEnvironmentItem, HomeEnvironmentItem>(
        cms?.environment?.items,
        d.environment.items,
        (it) => !hasText(it.icon, it.name, it.description),
        (it, fb) => ({
          icon: iconOr(it.icon, fb?.icon ?? 'sun'),
          name: pick(it.name, fb?.name ?? ''),
          description: pick(it.description, fb?.description ?? ''),
          image: it.image ?? null,
        })
      ),
    },
    educators: {
      label: pick(cms?.educators?.label, d.educators.label),
      title: pick(cms?.educators?.title, d.educators.title),
      body: pick(cms?.educators?.body, d.educators.body),
    },
    safety: {
      label: pick(cms?.safety?.label, d.safety.label),
      title: pick(cms?.safety?.title, d.safety.title),
      lede: pick(cms?.safety?.lede, d.safety.lede),
      items: mergeItems<HomePageSafetyItem, HomeSafetyItem>(
        cms?.safety?.items,
        d.safety.items,
        (it) => !hasText(it.icon, it.title, it.description),
        (it, fb) => ({
          icon: iconOr(it.icon, fb?.icon ?? 'sparkles'),
          title: pick(it.title, fb?.title ?? ''),
          description: pick(it.description, fb?.description ?? ''),
        })
      ),
    },
    admission: {
      label: pick(cms?.admission?.label, d.admission.label),
      title: pick(cms?.admission?.title, d.admission.title),
      body: pick(cms?.admission?.body, d.admission.body),
      steps: mergeItems<HomePageStep, HomeStep>(
        cms?.admission?.steps,
        d.admission.steps,
        (it) => !hasText(it.title, it.description),
        (it, fb) => ({
          title: pick(it.title, fb?.title ?? ''),
          description: pick(it.description, fb?.description ?? ''),
        })
      ),
      whatsappStep: {
        title: pick(
          cms?.admission?.whatsappStep?.title,
          d.admission.whatsappStep.title
        ),
        description: pick(
          cms?.admission?.whatsappStep?.description,
          d.admission.whatsappStep.description
        ),
      },
      hoursLabel: pick(cms?.admission?.hoursLabel, d.admission.hoursLabel),
      phoneLabel: pick(cms?.admission?.phoneLabel, d.admission.phoneLabel),
      emailLabel: pick(cms?.admission?.emailLabel, d.admission.emailLabel),
      addressLabel: pick(
        cms?.admission?.addressLabel,
        d.admission.addressLabel
      ),
      whatsappLabel: pick(
        cms?.admission?.whatsappLabel,
        d.admission.whatsappLabel
      ),
      mapsLabel: pick(cms?.admission?.mapsLabel, d.admission.mapsLabel),
      emptyNote: pick(cms?.admission?.emptyNote, d.admission.emptyNote),
      /* Optional operational info — no defaults; renders only when the CMS
         carries real (owner-verified) values. */
      requirements: (cms?.admission?.requirements ?? [])
        .map((r) => nonEmpty(r))
        .filter((r): r is string => Boolean(r)),
      scheduleNote: nonEmpty(cms?.admission?.scheduleNote),
      feeNote: nonEmpty(cms?.admission?.feeNote),
    },
    closing: {
      title: pick(cms?.closing?.title, d.closing.title),
      lede: pick(cms?.closing?.lede, d.closing.lede),
      primaryCta: pick(cms?.closing?.primaryCta, d.closing.primaryCta),
      whatsappCta: pick(cms?.closing?.whatsappCta, d.closing.whatsappCta),
    },
    whatsapp: {
      visitMessage: pick(
        cms?.whatsapp?.visitMessage,
        d.whatsapp.visitMessage
      ),
      contactMessage: pick(
        cms?.whatsapp?.contactMessage,
        d.whatsapp.contactMessage
      ),
    },
  }
}

/* Normalizes the optional operational fields a program doc carries from the
   CMS: blank strings and empty arrays collapse to null/[] so the card meta
   block renders nothing until real values exist. CMS docs win; the neutral
   fallback set only appears when the CMS has no programs at all. */
export function resolvePrograms(cms: Program[] | null | undefined): Program[] {
  const list = (cms ?? []).map((p) => ({
    ...p,
    schedule: nonEmpty(p.schedule),
    fee: nonEmpty(p.fee),
    requirements: (p.requirements ?? [])
      .map((r) => nonEmpty(r))
      .filter((r): r is string => Boolean(r)),
  }))
  return list.length ? list : programsFallback
}

/* --------------------- Program & teacher fallbacks --------------------- */
/* Used only when the CMS returns no programs or teachers at all. Kept neutral
   — generic group placeholders, no invented staff names or school claims. */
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
    shortDescription:
      'Program bermain terpandu untuk anak usia 1-3 tahun yang menstimulasi motorik, sensorik, dan bahasa awal.',
    fullDescription: createBlockContent(
      'Toddler Class dirancang untuk anak usia 1-3 tahun untuk mendukung perkembangan motorik kasar, motorik halus, kognitif, bahasa, serta sosial-emosional melalui kegiatan bermain yang terstruktur dan menyenangkan. Anak belajar sambil bermain di lingkungan yang nyaman dan stimulatif.'
    ),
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
    shortDescription:
      'Program persiapan sekolah untuk anak usia 2-4 tahun dengan fokus pada kemandirian, sosialisasi, dan kognitif dasar.',
    fullDescription: createBlockContent(
      'Playgroup menawarkan lingkungan belajar yang menghargai perkembangan unik setiap anak. Kegiatan dirancang seputar bermain bermakna, rutinitas harian, bermain peran, seni, cerita, dan eksplorasi sederhana untuk membangun fondasi karakter dan rasa ingin tahu.'
    ),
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
    shortDescription:
      'Program Pendidikan Anak Usia Dini tingkat pertama untuk anak usia 4-5 tahun dengan pembelajaran tematik dan bermain bermakna.',
    fullDescription: createBlockContent(
      'TK A mencakup enam area perkembangan anak usia dini: nilai agama & moral, fisik-motorik, kognitif, bahasa, sosial-emosional, dan seni. Kegiatan proyek sederhana memberi ruang bagi anak untuk mengeksplorasi topik yang menarik bagi mereka sambil berlatih berpikir, berkarya, dan bekerja sama.'
    ),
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
    shortDescription:
      'Program persiapan sekolah dasar untuk anak usia 5-6 tahun dengan fokus kesiapan akademik & sosial-emosional.',
    fullDescription: createBlockContent(
      'TK B adalah tahap persiapan sebelum anak memasuki SD. Program difokuskan pada kesiapan membaca, menulis, berhitung, serta kematangan sosial-emosional untuk membantu anak bertransisi ke sekolah dasar dengan percaya diri dan antusias.'
    ),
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
    bio: createBlockContent(
      'Profil dan kualifikasi tim pendidik dibagikan kepada orang tua saat kunjungan sekolah.'
    ),
    photo: placeholderImage,
    education: [],
    experience: [],
    specialties: ['Motorik & sensorik', 'Bahasa awal', 'Sosial-emosional'],
    order: 1,
  },
  {
    _id: 'teacher-playgroup',
    name: 'Pendidik Playgroup',
    slug: { current: 'pendidik-playgroup' },
    role: 'Pendamping kelompok usia 2–4 tahun',
    bio: createBlockContent(
      'Profil dan kualifikasi tim pendidik dibagikan kepada orang tua saat kunjungan sekolah.'
    ),
    photo: placeholderImage,
    education: [],
    experience: [],
    specialties: ['Kemandirian & rutinitas', 'Pre-literasi', 'Bermain peran & seni'],
    order: 2,
  },
  {
    _id: 'teacher-tk-a',
    name: 'Pendidik TK A',
    slug: { current: 'pendidik-tk-a' },
    role: 'Pendamping kelompok usia 4–5 tahun',
    bio: createBlockContent(
      'Profil dan kualifikasi tim pendidik dibagikan kepada orang tua saat kunjungan sekolah.'
    ),
    photo: placeholderImage,
    education: [],
    experience: [],
    specialties: ['Literasi & numerasi awal', 'Proyek tematik', 'Sosial-emosional'],
    order: 3,
  },
  {
    _id: 'teacher-tk-b',
    name: 'Pendidik TK B',
    slug: { current: 'pendidik-tk-b' },
    role: 'Pendamping kelompok usia 5–6 tahun',
    bio: createBlockContent(
      'Profil dan kualifikasi tim pendidik dibagikan kepada orang tua saat kunjungan sekolah.'
    ),
    photo: placeholderImage,
    education: [],
    experience: [],
    specialties: ['Kesiapan calistung', 'Kemandirian belajar', 'Transisi ke SD'],
    order: 4,
  },
]
