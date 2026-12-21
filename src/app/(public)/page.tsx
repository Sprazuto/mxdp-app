import type { ComponentType, ReactNode, SVGProps } from 'react'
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
import type { HomeIconKey } from '@/content/icons'
import type { Program, Teacher } from '@/types'
import { getHomePage, getLegalDocuments, getPrograms, getTeachers, urlFor } from '@/lib/sanity'
import {
  resolveHomePage,
  resolvePrograms,
  teachersFallback,
} from '@/content/defaults'
import { phoneEntries, whatsappHref } from '@/lib/site'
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
import ProfileMap from '@/components/profile-map'
import ScrollCraftMount from '@/components/ScrollCraftMount'

/* ---------------------------------------------------------------- helpers - */

const PROGRAM_ART: Record<string, 'toddler' | 'playgroup' | 'tka' | 'tkb'> = {
  'toddler-class': 'toddler',
  toddler: 'toddler',
  playgroup: 'playgroup',
  'kelompok-bermain': 'playgroup',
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

/* CMS list items keep the same pastel cycle the hardcoded cards used. */
const PILLAR_TINT = [
  ['var(--mx-pink)', 'var(--mx-pink-deep)'],
  ['var(--mx-peach)', 'var(--mx-peach-deep)'],
  ['var(--mx-mint)', 'var(--mx-mint-deep)'],
  ['var(--mx-sky)', 'var(--mx-sky-deep)'],
  ['var(--mx-lav)', 'var(--mx-lav-deep)'],
] as const

const ENVIRONMENT_TINT = [
  ['var(--mx-peach)', 'var(--mx-peach-deep)'],
  ['var(--mx-mint)', 'var(--mx-mint-deep)'],
  ['var(--mx-sky)', 'var(--mx-sky-deep)'],
  ['var(--mx-lav)', 'var(--mx-lav-deep)'],
  ['var(--mx-pink)', 'var(--mx-pink-deep)'],
] as const

const HOME_ICON: Record<HomeIconKey, ComponentType<SVGProps<SVGSVGElement>>> = {
  sun: Sun,
  tree: TreePine,
  book: BookOpen,
  palette: Palette,
  droplets: Droplets,
  utensils: Utensils,
  blocks: Blocks,
  heart: HeartHandshake,
  sprout: Sprout,
  door: DoorOpen,
  camera: Cctv,
  shapes: Shapes,
  baby: Baby,
  sparkles: Sparkles,
  rocket: Rocket,
  'graduation-cap': GraduationCap,
}

/* ------------------------------------------------------------------- page - */

export default async function Home() {
  const [homeDoc, programs, teachers, legalDocs, site] = await Promise.all([
    getHomePage().catch(() => null),
    getPrograms().catch(() => [] as Program[]),
    getTeachers().catch(() => [] as Teacher[]),
    getLegalDocuments().catch(() => []),
    getSite(),
  ])
  const home = resolveHomePage(homeDoc)
  const programList: Program[] = resolvePrograms(programs)
  const teacherList: Teacher[] = teachers.length ? teachers : teachersFallback
  const fill = (text: string) => text.replaceAll('{site}', site.name)
  const em = (text: string): ReactNode =>
    fill(text)
      .split('*')
      .map((part, i) => (i % 2 ? <em key={i}>{part}</em> : part))
  const steps = site.whatsappNumber
    ? [home.admission.whatsappStep, ...home.admission.steps.slice(1)]
    : home.admission.steps
  const visitWa = whatsappHref(site, fill(home.whatsapp.visitMessage))
  const contactWa = whatsappHref(site, fill(home.whatsapp.contactMessage))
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
                {fill(home.hero.badge)}
              </span>
              <h1 id="hero-title" className="sc-display">
                {em(home.hero.title)}
              </h1>
              <p className="sc-lede">
                {fill(home.hero.lede)}
              </p>
              <div className="hero-ctas">
                <a href="#kunjung" className="mx-btn mx-btn--primary">
                  <CalendarDays aria-hidden="true" />
                  {fill(home.hero.primaryCta)}
                </a>
                <a href="#program" className="mx-btn mx-btn--ghost">
                  {fill(home.hero.secondaryCta)}
                  <ArrowRight aria-hidden="true" />
                </a>
              </div>
            </div>

            <div className="sc-copy sc-copy--center" data-sc-cue="0.55 0.97" style={{ maxWidth: '40rem' }}>
              <p className="sc-display sc-display--md" style={{ textAlign: 'center' }}>
                {em(home.hero.cue)}
              </p>
            </div>

            <span className="hero-hint" data-sc-cue="0 0.28 0">
              {fill(home.hero.scrollHint)}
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
                <span className="sc-label">{fill(home.philosophy.label)}</span>
                <h2 id="filosofi-title" className="sc-display sc-display--lg" style={{ marginTop: 'var(--sc-4)' }}>
                  {fill(home.philosophy.title)}
                </h2>
              </div>
              <p className="sc-body" data-sc-in>
                {em(home.philosophy.body)}
              </p>
            </div>

            <div className="pillar-grid" data-sc-in data-sc-stagger="90">
              {home.philosophy.pillars.map((p, i) => {
                const Icon = HOME_ICON[p.icon]
                const [tint, color] = PILLAR_TINT[i % PILLAR_TINT.length]
                return (
                  <article key={p.title} className="pillar">
                    <span className="pillar__icon" style={{ backgroundColor: tint, color }}>
                      <Icon aria-hidden="true" />
                    </span>
                    <h3>{fill(p.title)}</h3>
                    <p>{fill(p.description)}</p>
                    <span className="pillar__foot">{fill(p.footnote)}</span>
                  </article>
                )
              })}
            </div>

            <figure className="pull-quote" data-sc-in>
              <blockquote>
                {fill(home.philosophy.quote)}
              </blockquote>
              <cite>{fill(home.philosophy.quoteAttribution)}</cite>
            </figure>
          </div>
        </section>

        {/* ===================================================== PROFILE ===== */}
        {home.profile ? (
          <section
            id="profil"
            className="sc-section act-profile"
            data-sc-act="flow"
            aria-labelledby="profil-title"
            style={{ scrollMarginTop: 'var(--mx-header-h)' }}
          >
            <PaperEdge style={{ color: 'var(--mx-peach-soft)' }} />
            <div className="sc-wrap">
              <div className="profile-grid">
                {(() => {
                  const img = home.profile.image
                    ? urlFor(home.profile.image)
                        ?.width(1200)
                        .height(900)
                        .fit('crop')
                        .crop('entropy')
                        .auto('format')
                        .url()
                    : null
                  return img || site.mapsUrl ? (
                    <div className="profile-media" data-sc-in>
                      {img ? (
                        <figure className="profile-photo">
                          <img
                            src={img}
                            alt={home.profile.image?.alt || fill(home.profile.title)}
                            width={1200}
                            height={900}
                            loading="lazy"
                            decoding="async"
                          />
                        </figure>
                      ) : null}
                      {site.mapsUrl ? (
                        <>
                          <ProfileMap label={fill(home.profile.title)} />
                          <a
                            href={site.mapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mx-link profile-map__link"
                          >
                            <MapPin aria-hidden="true" />
                            {fill(home.admission.mapsLabel)}
                          </a>
                        </>
                      ) : null}
                    </div>
                  ) : null
                })()}
                <div className="sc-stack" data-sc-in>
                  {home.profile.label ? (
                    <span className="sc-label">{fill(home.profile.label)}</span>
                  ) : null}
                  {home.profile.title ? (
                    <h2 id="profil-title" className="sc-display sc-display--lg" style={{ marginTop: 'var(--sc-4)' }}>
                      {em(home.profile.title)}
                    </h2>
                  ) : null}
                  {home.profile.body ? (
                    <p className="sc-body">{em(home.profile.body)}</p>
                  ) : null}
                  {home.profile.facts.length ? (
                    // data-sc-in is what the engine observes — without it the
                    // staggered fact cards never receive .sc-in and stay
                    // opacity:0 on desktop viewports.
                    <ul className="profile-facts" data-sc-in data-sc-stagger="70">
                      {home.profile.facts.map((f) => (
                        <li key={`${f.value}-${f.label}`}>
                          <strong>{fill(f.value)}</strong>
                          <span>{fill(f.label)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {legalDocs.length ? (
                    <a href="/legalitas" className="mx-link profile-legal__link">
                      Lihat dokumen legalitas
                      <ArrowRight aria-hidden="true" />
                    </a>
                  ) : null}
                </div>
              </div>
            </div>
          </section>
        ) : null}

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
                <span className="sc-label">{fill(home.programs.label)}</span>
                <h2 id="program-title" className="sc-display sc-display--lg">
                  {fill(home.programs.title)}
                </h2>
                <p className="sc-body">
                  {fill(home.programs.body)}
                </p>
                <span className="rail__hint">
                  {fill(home.programs.scrollHint)}
                  <ArrowRight aria-hidden="true" />
                </span>
              </div>

              {programList.map((p: Program, i: number) => (
                <article key={p.slug?.current ?? p.title} className="program-card">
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
                    {p.schedule || p.fee || p.requirements?.length ? (
                      <dl className="program-card__meta">
                        {p.schedule ? (
                          <div>
                            <dt>Jadwal</dt>
                            <dd>{fill(p.schedule)}</dd>
                          </div>
                        ) : null}
                        {p.fee ? (
                          <div>
                            <dt>Biaya</dt>
                            <dd>{fill(p.fee)}</dd>
                          </div>
                        ) : null}
                        {p.requirements?.length ? (
                          <div>
                            <dt>Syarat</dt>
                            <dd>{p.requirements.map((r) => fill(r)).join(', ')}</dd>
                          </div>
                        ) : null}
                      </dl>
                    ) : null}
                    <div className="program-card__foot">
                      <a href="#kunjung" className="mx-link">
                        {fill(home.programs.cardCta)}
                        <ArrowRight aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                </article>
              ))}

              <div className="rail__cta">
                <GraduationCap style={{ width: '2.5rem', height: '2.5rem', color: 'var(--mx-lav-deep)' }} aria-hidden="true" />
                <h3 className="sc-display sc-display--md">{fill(home.programs.ctaTitle)}</h3>
                <p className="sc-body" style={{ fontSize: 'var(--sc-t-sm)' }}>
                  {fill(home.programs.ctaBody)}
                </p>
                <a href="#kunjung" className="mx-btn mx-btn--ghost">
                  {fill(home.programs.ctaButton)}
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
                <span className="sc-label">{fill(home.environment.label)}</span>
                <h2 id="lingkungan-title" className="sc-display sc-display--lg" style={{ marginTop: 'var(--sc-4)' }}>
                  {fill(home.environment.title)}
                </h2>
              </div>
              <p className="sc-body" data-sc-in>
                {fill(home.environment.body)}
              </p>
            </div>

            <div className="env-grid" data-sc-in data-sc-stagger="70">
              {home.environment.items.map((f, i) => {
                const Icon = HOME_ICON[f.icon]
                const [tint, color] = ENVIRONMENT_TINT[i % ENVIRONMENT_TINT.length]
                const img = urlFor(f.image)
                  ?.width(960)
                  .height(640)
                  .fit('crop')
                  .crop('entropy')
                  .auto('format')
                  .url()
                return (
                  <article key={f.name} className={`env-card${img ? ' env-card--photo' : ''}`}>
                    {img && (
                      <img
                        className="env-card__img"
                        src={img}
                        alt={f.image?.alt || fill(f.name)}
                        width={960}
                        height={640}
                        loading="lazy"
                        decoding="async"
                      />
                    )}
                    <div className="env-card__body">
                      <span className="env-card__icon" style={{ backgroundColor: tint, color }}>
                        <Icon aria-hidden="true" />
                      </span>
                      <h3>{fill(f.name)}</h3>
                      <p>{fill(f.description)}</p>
                    </div>
                  </article>
                )
              })}
            </div>

            <p className="env-note" data-sc-in>
              <Rocket aria-hidden="true" />
              {fill(home.environment.note)}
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
                <span className="sc-label">{fill(home.educators.label)}</span>
                <h2 id="pendidik-title" className="sc-display sc-display--lg" style={{ marginTop: 'var(--sc-4)' }}>
                  {fill(home.educators.title)}
                </h2>
              </div>
              <p className="sc-body" data-sc-in>
                {fill(home.educators.body)}
              </p>
            </div>

            <div className="edu-grid" data-sc-in data-sc-stagger="70">
              {teacherList.map((t: Teacher, i: number) => {
                const photo = urlFor(t.photo)
                  ?.width(560)
                  .height(560)
                  .fit('crop')
                  .crop('entropy')
                  .auto('format')
                  .url()
                return (
                  <article key={t.slug?.current ?? t.name} className="edu-card">
                    {photo ? (
                      <img
                        className="edu-card__photo"
                        src={photo}
                        alt={t.photo?.alt || `Potret ${t.name}`}
                        width={560}
                        height={560}
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <EducatorBadge initials={initialsOf(t.name).toUpperCase()} tone={i} />
                    )}
                    <h3>{t.name}</h3>
                    <p className="role">{t.role}</p>
                    <div className="edu-card__tags">
                      {t.specialties.slice(0, 3).map((s: string) => (
                        <span key={s} className="mx-chip">{s}</span>
                      ))}
                    </div>
                  </article>
                )
              })}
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
                  <span className="sc-label">{fill(home.safety.label)}</span>
                  <h2 id="keamanan-title" className="sc-display sc-display--lg" style={{ marginTop: 'var(--sc-4)' }}>
                    {em(home.safety.title)}
                  </h2>
                  <p className="sc-lede">
                    {fill(home.safety.lede)}
                  </p>
                </div>
                <ul className="safety-list">
                  {home.safety.items.map((s, i) => {
                    const Icon = HOME_ICON[s.icon]
                    return (
                      <li key={s.title} className="safety-item" data-sc-cue={`${0.08 + i * 0.07} 0.98`}>
                        <span className="safety-item__icon">
                          <Icon aria-hidden="true" />
                        </span>
                        <div>
                          <h3>{fill(s.title)}</h3>
                          <p>{fill(s.description)}</p>
                        </div>
                      </li>
                    )
                  })}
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
                  <span className="sc-label">{fill(home.admission.label)}</span>
                  <h2 id="admisi-title" className="sc-display sc-display--lg" style={{ marginTop: 'var(--sc-4)' }}>
                    {fill(home.admission.title)}
                  </h2>
                  <p className="sc-body">
                    {fill(home.admission.body)}
                  </p>
                </div>
                <ol className="steps" data-sc-in data-sc-stagger="80">
                  {steps.map((s) => (
                    <li key={s.title}>
                      <div>
                        <h3>{fill(s.title)}</h3>
                        <p>{fill(s.description)}</p>
                      </div>
                    </li>
                  ))}
                </ol>
                {home.admission.requirements.length ||
                home.admission.scheduleNote ||
                home.admission.feeNote ? (
                  <div className="admissions-info" data-sc-in>
                    {home.admission.requirements.length ? (
                      <div className="admissions-info__block">
                        <h3>Syarat pendaftaran</h3>
                        <ul>
                          {home.admission.requirements.map((r) => (
                            <li key={r}>{fill(r)}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                    {home.admission.scheduleNote ? (
                      <p className="admissions-info__note">
                        <strong>Jadwal</strong>
                        {fill(home.admission.scheduleNote)}
                      </p>
                    ) : null}
                    {home.admission.feeNote ? (
                      <p className="admissions-info__note">
                        <strong>Biaya</strong>
                        {fill(home.admission.feeNote)}
                      </p>
                    ) : null}
                  </div>
                ) : null}
                <div className="contact-card" data-sc-in>
                  {site.hours ? (
                    <div className="contact-card__row">
                      <Clock aria-hidden="true" />
                      <div>
                        <strong>{fill(home.admission.hoursLabel)}</strong>
                        {site.hours}
                      </div>
                    </div>
                  ) : null}
                  {site.phone ? (
                    <div className="contact-card__row">
                      <Phone aria-hidden="true" />
                      <div>
                        <strong>{fill(home.admission.phoneLabel)}</strong>
                        {phoneEntries(site.phone).map((entry) => (
                          <a key={entry.label} href={entry.tel ? `tel:${entry.tel}` : undefined}>
                            {entry.label}
                          </a>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {site.email ? (
                    <div className="contact-card__row">
                      <Mail aria-hidden="true" />
                      <div>
                        <strong>{fill(home.admission.emailLabel)}</strong>
                        <a href={`mailto:${site.email}`}>{site.email}</a>
                      </div>
                    </div>
                  ) : null}
                  {site.address ? (
                    <div className="contact-card__row">
                      <MapPin aria-hidden="true" />
                      <div>
                        <strong>{fill(home.admission.addressLabel)}</strong>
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
                      {fill(home.admission.whatsappLabel)}
                    </a>
                  ) : null}
                  {site.mapsUrl ? (
                    <a
                      href={site.mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mx-btn mx-btn--ghost"
                      style={{ marginTop: 'var(--sc-2)' }}
                    >
                      <MapPin aria-hidden="true" />
                      {fill(home.admission.mapsLabel)}
                    </a>
                  ) : null}
                  {!hasDirectContact ? (
                    <p className="contact-card__row" style={{ margin: 0 }}>
                      {fill(home.admission.emptyNote)}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="admissions-form-col" data-sc-in>
                <AdmissionForms
                  programs={programList.map((p) => ({
                    title: p.title,
                    ageGroup: p.ageGroup,
                  }))}
                  site={site}
                />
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
              {fill(home.closing.title)}
            </h2>
            <p className="sc-lede">
              {fill(home.closing.lede)}
            </p>
            <div className="closing-ctas">
              <a href="#kunjung" className="mx-btn mx-btn--primary">
                <CalendarDays aria-hidden="true" />
                {fill(home.closing.primaryCta)}
              </a>
              {contactWa ? (
                <a
                  href={contactWa}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mx-btn mx-btn--ghost"
                >
                  <MessageCircle aria-hidden="true" />
                  {fill(home.closing.whatsappCta)}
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
