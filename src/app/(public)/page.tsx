import {
  ArrowDown,
  ArrowRight,
  Baby,
  Blocks,
  BookOpen,
  CalendarDays,
  Cctv,
  CheckCircle2,
  Clock,
  DoorOpen,
  Droplets,
  GraduationCap,
  HeartHandshake,
  Mail,
  MapPin,
  MessageCircle,
  Palette,
  Phone,
  Rocket,
  Shapes,
  Sparkles,
  Sprout,
  Sun,
  TreePine,
  Utensils,
} from 'lucide-react'
import type { Program, Teacher } from '@/types'
import { getPrograms, getTeachers } from '@/lib/sanity'
import { programsFallback, teachersFallback } from '@/lib/fallback-data'
import { whatsappHref } from '@/lib/site'
import { getSite } from '@/lib/site-server'
import {
  Butterfly,
  Cloud,
  EducatorBadge,
  HeroHills,
  Lantern,
  PaperEdge,
  ProgramArt,
  Schoolhouse,
  Sun as SunScene,
} from '@/components/illustrations'
import { AdmissionForms } from '@/components/admission-forms'
import ScrollCraftMount from '@/components/ScrollCraftMount'

/* ---------------------------------------------------------------- helpers - */

const PROGRAM_ART: Record<string, 'toddler' | 'playgroup' | 'tka' | 'tkb'> = {
  'toddler-class': 'toddler',
  toddler: 'toddler',
  playgroup: 'playgroup',
  'tk-a': 'tka',
  'tk-b': 'tkb',
}
const ART_ORDER: Array<'toddler' | 'playgroup' | 'tka' | 'tkb'> = ['toddler', 'playgroup', 'tka', 'tkb']

function artFor(program: Program, i: number) {
  return PROGRAM_ART[program.slug.current] ?? ART_ORDER[i % ART_ORDER.length]
}

const DEGREE_TOKENS = new Set(['dra', 'dr', 'drg', 'drs', 'ir', 'prof', 'h', 'hj', 'm', 's', 'pd', 'psi', 'eng', 'kom', 'hum'])

function initialsOf(name: string): string {
  const parts = name
    .replace(/\./g, ' ')
    .split(/[\s,]+/)
    .filter((w) => w.length > 1 && !DEGREE_TOKENS.has(w.toLowerCase()))
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? parts[0]?.[1] ?? '')).toUpperCase()
}

/* program cards walk the owner's rainbow in order: pink, peach, mint, sky;
   the rail's lavender CTA card completes the sequence. */
const PROGRAM_TONE = ['mx-chip--pink', 'mx-chip--peach', 'mx-chip--mint', 'mx-chip--sky'] as const
const PROGRAM_CHECK = [
  'var(--mx-pink-deep)',
  'var(--mx-peach-deep)',
  'var(--mx-mint-deep)',
  'var(--mx-sky-deep)',
] as const

/* environment icons cycle the five pastels in order, then repeat */
const ENVIRONMENT = [
  {
    icon: Sun,
    tint: 'var(--mx-peach)',
    color: 'var(--mx-peach-deep)',
    name: 'Ruang Kelas Cerah',
    desc: 'Kelas terang dengan sudut-sudut aktivitas yang dirancang setinggi mata dan jangkauan anak.',
  },
  {
    icon: TreePine,
    tint: 'var(--mx-mint)',
    color: 'var(--mx-mint-deep)',
    name: 'Taman Bermain Luar',
    desc: 'Area bermain terbuka dengan permukaan empuk dan peralatan yang dirawat untuk eksplorasi aman.',
  },
  {
    icon: BookOpen,
    tint: 'var(--mx-sky)',
    color: 'var(--mx-sky-deep)',
    name: 'Pojok Baca & Cerita',
    desc: 'Koleksi buku cerita bergambar dan waktu bercerita harian yang menumbuhkan cinta literasi.',
  },
  {
    icon: Palette,
    tint: 'var(--mx-lav)',
    color: 'var(--mx-lav-deep)',
    name: 'Studio Seni & STEAM',
    desc: 'Meja karya untuk warna, tekstur, eksperimen sederhana, dan proyek-proyek tangan kecil.',
  },
  {
    icon: Droplets,
    tint: 'var(--mx-pink)',
    color: 'var(--mx-pink-deep)',
    name: 'Kamar Kecil Ramah Anak',
    desc: 'Fasilitas bersih berukuran anak yang mendukung kemandirian dan rutinitas sehat.',
  },
  {
    icon: Utensils,
    tint: 'var(--mx-peach)',
    color: 'var(--mx-peach-deep)',
    name: 'Area Makan Bersama',
    desc: 'Waktu makan dan camilan bersama yang melatih tata krama, mandiri, dan berbagi.',
  },
]

const SAFETY = [
  {
    icon: DoorOpen,
    title: 'Gerbang & antar-jemput terpantau',
    desc: 'Kedatangan dan kepulangan dicatat; anak hanya diserahkan kepada pendamping yang dikenali.',
  },
  {
    icon: Cctv,
    title: 'CCTV di area belajar & bermain',
    desc: 'Sudut-sudut utama sekolah terpantau kamera untuk ketenangan orang tua dan guru.',
  },
  {
    icon: Shapes,
    title: 'Peralatan bermain sesuai standar',
    desc: 'Mainan dan peralatan dipilih ramah anak serta dirawat dan diperiksa secara berkala.',
  },
  {
    icon: Baby,
    title: 'Rasio guru–anak terjaga',
    desc: 'Kelompok kelas kecil sehingga setiap anak benar-benar terlihat, terdengar, dan terjaga.',
  },
  {
    icon: Sparkles,
    title: 'Bersih & higienis setiap hari',
    desc: 'Ruang, alat bermain, dan area makan dibersihkan setiap hari sebelum anak tiba.',
  },
  {
    icon: HeartHandshake,
    title: 'Komunikasi terbuka dengan orang tua',
    desc: 'Guru mudah dihubungi dan kabar perkembangan anak dibagikan secara rutin.',
  },
]

const admissionSteps = (hasWhatsapp: boolean) => [
  {
    title: hasWhatsapp ? 'Isi formulir atau sapa kami' : 'Isi formulir kunjungan',
    desc: hasWhatsapp
      ? 'Ceritakan nama dan usia anak Anda — lewat formulir di samping atau WhatsApp.'
      : 'Ceritakan nama dan usia anak Anda lewat formulir di samping.',
  },
  {
    title: 'Kunjungi sekolah bersama si kecil',
    desc: 'Lihat ruang belajar, bertemu guru, dan biarkan anak mencoba suasana kelas.',
  },
  {
    title: 'Lengkapi pendaftaran PPDB',
    desc: 'Formulir singkat, lalu tim kami menghubungi Anda untuk verifikasi.',
  },
  {
    title: 'Hari pertama yang hangat',
    desc: 'Masa orientasi lembut — anak beradaptasi dengan tenang, orang tua tenang.',
  },
]

/* ------------------------------------------------------------------- page - */

export default async function Home() {
  const [programs, teachers, site] = await Promise.all([
    getPrograms().catch(() => [] as Program[]),
    getTeachers().catch(() => [] as Teacher[]),
    getSite(),
  ])
  const programList: Program[] = programs.length ? programs : programsFallback
  const teacherList: Teacher[] = teachers.length ? teachers : teachersFallback
  const steps = admissionSteps(Boolean(site.whatsappNumber))
  const visitWa = whatsappHref(site, `Halo ${site.name}, saya ingin menjadwalkan kunjungan sekolah untuk anak saya.`)
  const contactWa = whatsappHref(site, `Halo ${site.name}, saya ingin bertanya tentang program dan pendaftaran.`)
  const hasDirectContact = Boolean(site.hours || site.phone || site.email || site.address || visitWa)

  return (
    <>
      <div className="sc-grain" aria-hidden="true" />

      <main id="konten">
        {/* ======================================================= HERO ===== */}
        <section
          data-sc-act="pin"
          data-sc-span="2.2"
          data-sc-dwell="0.3"
          aria-labelledby="hero-title"
        >
          <div data-sc-stage className="hero-stage">
            <div className="hero-scene">
              <div className="hero-sun" data-sc-parallax="-0.9">
                <SunScene style={{ width: '100%' }} />
              </div>
              <div className="hero-cloud hero-cloud--1" data-sc-parallax="-0.25">
                <Cloud />
              </div>
              <div className="hero-cloud hero-cloud--2" data-sc-parallax="0.35">
                <Cloud />
              </div>
              <div className="hero-cloud hero-cloud--3" data-sc-parallax="-0.15">
                <Cloud />
              </div>
              <Butterfly className="hero-butterfly hero-butterfly--1" />
              <Butterfly className="hero-butterfly hero-butterfly--2" color="var(--mx-lav)" />
              <HeroHills className="hero-hills" />
              <div className="hero-school" data-sc-parallax="0.14">
                <Schoolhouse style={{ width: '100%' }} />
              </div>
            </div>
            <div className="sc-scrim sc-scrim--lead" aria-hidden="true" />

            <div className="sc-copy sc-copy--lead hero-copy" data-sc-cue="0 0.5 0">
              <span className="mx-chip mx-chip--pink" style={{ marginBottom: 'var(--sc-4)' }}>
                <Sparkles aria-hidden="true" />
                Kelompok Bermain & TK · Usia 1–6 Tahun
              </span>
              <h1 id="hero-title" className="sc-display">
                Hari-hari kecil yang tumbuh menjadi <em>besar.</em>
              </h1>
              <p className="sc-lede">
                {site.name} adalah taman bermain-belajar yang hangat untuk batita dan
                anak TK — tempat rasa ingin tahu dijaga, tangan kecil sibuk
                berkarya, dan setiap anak dipanggil namanya.
              </p>
              <div className="hero-ctas">
                <a href="#kunjung" className="mx-btn mx-btn--primary">
                  <CalendarDays aria-hidden="true" />
                  Jadwalkan Kunjungan
                </a>
                <a href="#program" className="mx-btn mx-btn--ghost">
                  Jelajahi Program
                  <ArrowRight aria-hidden="true" />
                </a>
              </div>
            </div>

            <div className="sc-copy sc-copy--center" data-sc-cue="0.55 0.97" style={{ maxWidth: '40rem' }}>
              <p className="sc-display sc-display--md" style={{ textAlign: 'center' }}>
                Bukan sekadar sekolah — <em>pagi pertama</em> dari ribuan pagi
                penuh tumbuh.
              </p>
            </div>

            <span className="hero-hint" data-sc-cue="0 0.28 0">
              Gulir untuk menjelajah
              <ArrowDown aria-hidden="true" />
            </span>
          </div>
        </section>

        {/* ================================================== PHILOSOPHY ===== */}
        <section
          id="filosofi"
          className="sc-section act-philosophy"
          data-sc-act="flow"
          aria-labelledby="filosofi-title"
          style={{ scrollMarginTop: 'var(--mx-header-h)' }}
        >
          <div className="sc-wrap">
            <div className="philosophy-lead">
              <div className="sc-stack" data-sc-in>
                <span className="sc-label">Filosofi Kami</span>
                <h2 id="filosofi-title" className="sc-display sc-display--lg" style={{ marginTop: 'var(--sc-4)' }}>
                  Bermain adalah pekerjaan paling serius di dunia anak.
                </h2>
              </div>
              <p className="sc-body" data-sc-in>
                Di {site.name}, belajar tidak duduk diam. Anak berhitung saat menyusun
                balok, bercerita saat bermain peran, dan belajar sabar saat
                menunggu giliran ayunan. Kurikulum kami memadukan Kurikulum
                Merdeka dengan pendekatan <em>learning through play</em> — karena
                fondasi terbaik dibangun dengan gembira.
              </p>
            </div>

            <div className="pillar-grid" data-sc-in data-sc-stagger="90">
              <article className="pillar">
                <span className="pillar__icon" style={{ backgroundColor: 'var(--mx-pink)', color: 'var(--mx-pink-deep)' }}>
                  <Blocks aria-hidden="true" />
                </span>
                <h3>Belajar Lewat Bermain</h3>
                <p>
                  Proyek, permainan bermakna, dan eksplorasi yang menumbuhkan
                  berpikir kritis, bahasa, dan imajinasi — bukan hafalan.
                </p>
                <span className="pillar__foot">Berbasis proyek</span>
              </article>
              <article className="pillar">
                <span className="pillar__icon" style={{ backgroundColor: 'var(--mx-peach)', color: 'var(--mx-peach-deep)' }}>
                  <HeartHandshake aria-hidden="true" />
                </span>
                <h3>Dikenal &amp; Disayangi</h3>
                <p>
                  Kelompok kecil dengan perhatian penuh — setiap anak dipahami
                  cara belajarnya, bukan dipaksa menjadi sama.
                </p>
                <span className="pillar__foot">Bimbingan individual</span>
              </article>
              <article className="pillar">
                <span className="pillar__icon" style={{ backgroundColor: 'var(--mx-mint)', color: 'var(--mx-mint-deep)' }}>
                  <Sprout aria-hidden="true" />
                </span>
                <h3>Tumbuh Utuh</h3>
                <p>
                  Motorik, kognitif, bahasa, sosial-emosional, seni, dan nilai
                  moral dirawat bersama — tidak ada yang tertinggal.
                </p>
                <span className="pillar__foot">Enam area perkembangan</span>
              </article>
            </div>

            <figure className="pull-quote" data-sc-in>
              <blockquote>
                “Anak yang bermain dengan sungguh-sungguh sedang belajar paling
                dalam.”
              </blockquote>
              <cite>Cara kami melihat anak di {site.name}</cite>
            </figure>
          </div>
        </section>

        {/* ==================================================== PROGRAMS ===== */}
        <section
          id="program"
          className="act-programs"
          data-sc-act="pan"
          data-sc-span="4.2"
          aria-labelledby="program-title"
          style={{ scrollMarginTop: 'var(--mx-header-h)' }}
        >
          <PaperEdge style={{ color: 'var(--mx-peach-soft)' }} />
          <div data-sc-stage className="programs-stage">
            <div className="rail" data-sc-pan="0.12">
              <div className="rail__lead">
                <span className="sc-label">Program Per Usia</span>
                <h2 id="program-title" className="sc-display sc-display--lg">
                  Satu perjalanan, empat babak kecil.
                </h2>
                <p className="sc-body">
                  Setiap kelompok usia punya ritme, ruang, dan tantangannya
                  sendiri. Temukan babak yang pas untuk anak Anda.
                </p>
                <span className="rail__hint">
                  Gulir untuk menggeser
                  <ArrowRight aria-hidden="true" />
                </span>
              </div>

              {programList.map((p: Program, i: number) => (
                <article key={p._id} className="program-card">
                  <div className="program-card__art">
                    <span className={`mx-chip ${PROGRAM_TONE[i % PROGRAM_TONE.length]} program-card__age`}>
                      {p.ageGroup}
                    </span>
                    <ProgramArt variant={artFor(p, i)} />
                  </div>
                  <div className="program-card__body">
                    <h3>{p.title}</h3>
                    <p>{p.shortDescription}</p>
                    <ul className="program-card__feats">
                      {p.features.slice(0, 4).map((f: string) => (
                        <li key={f}>
                          <CheckCircle2
                            aria-hidden="true"
                            style={{ color: PROGRAM_CHECK[i % PROGRAM_CHECK.length] }}
                          />
                          {f}
                        </li>
                      ))}
                    </ul>
                    <div className="program-card__foot">
                      <a href="#kunjung" className="mx-link">
                        Tanyakan program ini
                        <ArrowRight aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                </article>
              ))}

              <div className="rail__cta">
                <GraduationCap style={{ width: '2.5rem', height: '2.5rem', color: 'var(--mx-lav-deep)' }} aria-hidden="true" />
                <h3 className="sc-display sc-display--md">Ragu memilih?</h3>
                <p className="sc-body" style={{ fontSize: 'var(--sc-t-sm)' }}>
                  Ceritakan usia dan kebiasaan anak Anda — kami bantu memetakan
                  program yang paling pas.
                </p>
                <a href="#kunjung" className="mx-btn mx-btn--ghost">
                  Ceritakan anak Anda
                  <ArrowRight aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* =============================================== ENVIRONMENT ======= */}
        <section
          id="lingkungan"
          className="sc-section act-environment"
          data-sc-act="flow"
          aria-labelledby="lingkungan-title"
          style={{ scrollMarginTop: 'var(--mx-header-h)' }}
        >
          <PaperEdge style={{ color: 'var(--sc-canvas)' }} />
          <div className="sc-wrap">
            <div className="philosophy-lead">
              <div className="sc-stack" data-sc-in>
                <span className="sc-label">Lingkungan Belajar</span>
                <h2 id="lingkungan-title" className="sc-display sc-display--lg" style={{ marginTop: 'var(--sc-4)' }}>
                  Ruang yang dibuat setinggi mata anak.
                </h2>
              </div>
              <p className="sc-body" data-sc-in>
                Setiap sudut {site.name} dirancang untuk ukuran, ritme, dan rasa ingin
                tahu anak — terang, hangat, dan mudah diawasi guru.
              </p>
            </div>

            <div className="env-grid" data-sc-in data-sc-stagger="70">
              {ENVIRONMENT.map((f) => (
                <article key={f.name} className="env-card">
                  <span className="env-card__icon" style={{ backgroundColor: f.tint, color: f.color }}>
                    <f.icon aria-hidden="true" />
                  </span>
                  <h3>{f.name}</h3>
                  <p>{f.desc}</p>
                </article>
              ))}
            </div>

            <p className="env-note" data-sc-in>
              <Rocket aria-hidden="true" />
              Foto dan dokumentasi fasilitas terbaru kami bagikan langsung saat
              kunjungan sekolah — datang dan lihat sendiri.
            </p>
          </div>
        </section>

        {/* ================================================== EDUCATORS ====== */}
        <section
          id="pendidik"
          className="sc-section act-educators"
          data-sc-act="flow"
          aria-labelledby="pendidik-title"
          style={{ scrollMarginTop: 'var(--mx-header-h)' }}
        >
          <PaperEdge style={{ color: 'var(--mx-sky-soft)' }} />
          <div className="sc-wrap">
            <div className="philosophy-lead">
              <div className="sc-stack" data-sc-in>
                <span className="sc-label">Tim Pendidik</span>
                <h2 id="pendidik-title" className="sc-display sc-display--lg" style={{ marginTop: 'var(--sc-4)' }}>
                  Orang-orang di balik pagi yang hangat.
                </h2>
              </div>
              <p className="sc-body" data-sc-in>
                Guru yang tahu bahwa pelajaran paling penting di usia dini
                adalah merasa aman, berani mencoba, dan disayangi.
              </p>
            </div>

            <div className="edu-grid" data-sc-in data-sc-stagger="70">
              {teacherList.map((t: Teacher, i: number) => (
                <article key={t._id} className="edu-card">
                  <EducatorBadge initials={initialsOf(t.name).toUpperCase()} tone={i} />
                  <h3>{t.name}</h3>
                  <p className="role">{t.role}</p>
                  <div className="edu-card__tags">
                    {t.specialties.slice(0, 3).map((s: string) => (
                      <span key={s} className="mx-chip">{s}</span>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ===================================================== SAFETY ====== */}
        <section
          id="keamanan"
          data-sc-act="pin"
          data-sc-span="2.6"
          aria-labelledby="keamanan-title"
        >
          <PaperEdge style={{ color: 'var(--mx-night)' }} />
          <div data-sc-stage className="safety-stage">
            <div className="safety-stars" aria-hidden="true">
              <span style={{ top: '14%', left: '10%' }} />
              <span style={{ top: '22%', right: '16%', animationDelay: '0.8s' }} />
              <span style={{ top: '40%', left: '46%', animationDelay: '1.6s' }} />
              <span style={{ top: '12%', left: '60%', animationDelay: '2.2s' }} />
              <span style={{ bottom: '18%', right: '8%', animationDelay: '1.1s' }} />
              <span style={{ bottom: '30%', left: '6%', animationDelay: '2.8s' }} />
            </div>
            <div className="safety-inner">
              <div className="safety-grid">
                <div className="safety-copy" data-sc-cue="0 0.92 0">
                  <Lantern className="safety-lantern" />
                  <span className="sc-label">Keamanan &amp; Perawatan</span>
                  <h2 id="keamanan-title" className="sc-display sc-display--lg" style={{ marginTop: 'var(--sc-4)' }}>
                    Tenang menitipkan, <em>senang</em> menjemput.
                  </h2>
                  <p className="sc-lede">
                    Kepercayaan Anda adalah hal paling serius yang kami jaga —
                    lewat rutinitas kecil yang dilakukan teliti setiap hari.
                  </p>
                </div>
                <ul className="safety-list">
                  {SAFETY.map((s, i) => (
                    <li key={s.title} className="safety-item" data-sc-cue={`${0.08 + i * 0.07} 0.98`}>
                      <span className="safety-item__icon">
                        <s.icon aria-hidden="true" />
                      </span>
                      <div>
                        <h3>{s.title}</h3>
                        <p>{s.desc}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* ================================================ ADMISSIONS ======= */}
        <section
          id="admisi"
          className="sc-section act-admissions"
          data-sc-act="flow"
          aria-labelledby="admisi-title"
          style={{ scrollMarginTop: 'var(--mx-header-h)' }}
        >
          <PaperEdge style={{ color: 'var(--sc-canvas)' }} />
          <div className="sc-wrap">
            <div className="admissions-grid">
              <div>
                <div className="sc-stack" data-sc-in>
                  <span className="sc-label">Admisi &amp; Kunjungan</span>
                  <h2 id="admisi-title" className="sc-display sc-display--lg" style={{ marginTop: 'var(--sc-4)' }}>
                    Mulai dari sebuah kunjungan singkat.
                  </h2>
                  <p className="sc-body">
                    Cara terbaik mengenal sekolah adalah datang langsung.
                    Empat langkah kecil ini membawa anak Anda ke hari pertamanya.
                  </p>
                </div>
                <ol className="steps" data-sc-in data-sc-stagger="80">
                  {steps.map((s) => (
                    <li key={s.title}>
                      <div>
                        <h3>{s.title}</h3>
                        <p>{s.desc}</p>
                      </div>
                    </li>
                  ))}
                </ol>
                <div className="contact-card" data-sc-in>
                  {site.hours ? (
                    <div className="contact-card__row">
                      <Clock aria-hidden="true" />
                      <div>
                        <strong>Jam kunjungan</strong>
                        {site.hours}
                      </div>
                    </div>
                  ) : null}
                  {site.phone ? (
                    <div className="contact-card__row">
                      <Phone aria-hidden="true" />
                      <div>
                        <strong>Telepon</strong>
                        <a href={`tel:${site.phone.replace(/\s/g, '')}`}>{site.phone}</a>
                      </div>
                    </div>
                  ) : null}
                  {site.email ? (
                    <div className="contact-card__row">
                      <Mail aria-hidden="true" />
                      <div>
                        <strong>Email</strong>
                        <a href={`mailto:${site.email}`}>{site.email}</a>
                      </div>
                    </div>
                  ) : null}
                  {site.address ? (
                    <div className="contact-card__row">
                      <MapPin aria-hidden="true" />
                      <div>
                        <strong>Alamat</strong>
                        {site.address}
                      </div>
                    </div>
                  ) : null}
                  {visitWa ? (
                    <a
                      href={visitWa}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mx-btn mx-btn--ghost"
                      style={{ marginTop: 'var(--sc-2)' }}
                    >
                      <MessageCircle aria-hidden="true" />
                      Sapa via WhatsApp
                    </a>
                  ) : null}
                  {!hasDirectContact ? (
                    <p className="contact-card__row" style={{ margin: 0 }}>
                      Kontak langsung segera tersedia — sementara ini silakan
                      gunakan formulir kunjungan di samping.
                    </p>
                  ) : null}
                </div>
              </div>

              <div data-sc-in>
                <AdmissionForms programs={programList} site={site} />
              </div>
            </div>
          </div>
        </section>

        {/* ==================================================== CLOSING ====== */}
        <section
          className="sc-section act-closing"
          data-sc-act="flow"
          aria-labelledby="closing-title"
        >
          <PaperEdge style={{ color: 'var(--sc-canvas)' }} />
          <div className="sc-wrap closing-inner" data-sc-in>
            <SunScene className="closing-sun" />
            <h2 id="closing-title" className="sc-display sc-display--lg">
              Pagi yang baik untuk memulai.
            </h2>
            <p className="sc-lede">
              Datang, lihat langsung, dan biarkan si kecil yang memutuskan —
              biasanya mereka tahu lebih dulu.
            </p>
            <div className="closing-ctas">
              <a href="#kunjung" className="mx-btn mx-btn--primary">
                <CalendarDays aria-hidden="true" />
                Jadwalkan Kunjungan
              </a>
              {contactWa ? (
                <a
                  href={contactWa}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mx-btn mx-btn--ghost"
                >
                  <MessageCircle aria-hidden="true" />
                  WhatsApp Kami
                </a>
              ) : null}
            </div>
          </div>
        </section>
      </main>
      <ScrollCraftMount />
    </>
  )
}
