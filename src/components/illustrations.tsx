/* ============================================================================
   MXDP illustrations — hand-authored flat "paper-cut" SVG scenes.
   All decorative: every component is aria-hidden by default.
   ========================================================================== */
import type { CSSProperties } from 'react'

type SvgProps = {
  className?: string
  style?: CSSProperties
}

/* --------------------------------------------------------------- wordmark - */
export function WordmarkMark({ className, style }: SvgProps) {
  return (
    <svg className={className} style={style} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <rect x="3" y="3" width="42" height="42" rx="14" fill="var(--mx-sky)" />
      <path d="M10 30c0-8 4-13 8-13 3 0 5 2 6 4 1-2 3-4 6-4 4 0 8 5 8 13H10Z" fill="#fffdf8" />
      <path d="M14 34h20v4a6 6 0 0 1-6 6h-8a6 6 0 0 1-6-6v-4Z" fill="var(--mx-pink)" />
      <circle cx="34" cy="13" r="4.5" fill="var(--mx-peach)" />
    </svg>
  )
}

/* ------------------------------------------------------------------- sun -- */
export function Sun({ className, style, rays = true }: SvgProps & { rays?: boolean }) {
  return (
    <svg className={className} style={style} viewBox="0 0 160 160" aria-hidden="true" focusable="false">
      {rays && (
        <g stroke="#f2b95c" strokeWidth="7" strokeLinecap="round">
          <line x1="80" y1="6" x2="80" y2="24" />
          <line x1="80" y1="136" x2="80" y2="154" />
          <line x1="6" y1="80" x2="24" y2="80" />
          <line x1="136" y1="80" x2="154" y2="80" />
          <line x1="28" y1="28" x2="41" y2="41" />
          <line x1="119" y1="119" x2="132" y2="132" />
          <line x1="132" y1="28" x2="119" y2="41" />
          <line x1="41" y1="119" x2="28" y2="132" />
        </g>
      )}
      <circle cx="80" cy="80" r="46" fill="var(--mx-peach)" />
      <circle cx="64" cy="66" r="12" fill="#fff0cd" opacity="0.9" />
    </svg>
  )
}

/* ----------------------------------------------------------------- cloud -- */
export function Cloud({ className, style }: SvgProps) {
  return (
    <svg className={className} style={style} viewBox="0 0 200 80" aria-hidden="true" focusable="false">
      <path
        d="M42 66c-16 0-28-9-28-21 0-11 9-19 20-20C40 13 54 6 70 8c13-6 34-4 44 6 17-2 34 7 38 21 14 2 24 9 24 19 0 8-8 12-20 12H42Z"
        fill="#fffdf8"
      />
      <path
        d="M42 66c-16 0-28-9-28-21 0-11 9-19 20-20C40 13 54 6 70 8c13-6 34-4 44 6 17-2 34 7 38 21 14 2 24 9 24 19 0 8-8 12-20 12H42Z"
        fill="#ddccf7" opacity="0.55" transform="translate(0 51.5) scale(1 0.22)"
      />
    </svg>
  )
}

/* ----------------------------------------------------------------- hills -- */
export function HeroHills({ className, style }: SvgProps) {
  return (
    <svg
      className={className}
      style={style}
      viewBox="0 0 1440 560"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
    >
      {/* far hill — desaturated sage, lightened for distance */}
      <path d="M0 240 C 240 170 480 150 720 190 C 960 230 1200 180 1440 230 L1440 560 L0 560 Z" fill="#d9efe2" />
      {/* mid hill — soft sage-mint, well below the anchor's saturation */}
      <path d="M0 320 C 220 270 500 260 760 300 C 1020 340 1240 280 1440 320 L1440 560 L0 560 Z" fill="#b4dfc7" />
      {/* trees on mid hill */}
      <g fill="#6aa887">
        <path d="M196 268c-14 0-24-9-24-20 0-12 10-20 22-20 2-12 14-20 26-18 10 2 18 10 18 20 12 1 20 10 20 19 0 11-10 19-22 19h-40Zm20 0h8v34h-8v-34Z" />
        <path d="M1180 282c-12 0-20-8-20-17 0-10 8-17 18-17 2-10 12-17 22-15 9 1 15 8 16 17 10 1 17 8 17 16 0 9-8 16-19 16h-34Zm17 0h7v28h-7v-28Z" />
      </g>
      {/* near hill — muted green, keeps depth without the candy saturation */}
      <path d="M0 420 C 260 360 560 370 820 410 C 1080 450 1280 400 1440 430 L1440 560 L0 560 Z" fill="#93ceb1" />
      {/* flowers — the remaining pastels, in order */}
      <g>
        <circle cx="210" cy="450" r="7" fill="var(--mx-pink)" />
        <circle cx="238" cy="470" r="5" fill="var(--mx-lav)" />
        <circle cx="1230" cy="452" r="7" fill="var(--mx-peach)" />
        <circle cx="1260" cy="436" r="5" fill="var(--mx-pink)" />
        <circle cx="90" cy="500" r="6" fill="var(--mx-sky)" />
        <circle cx="1350" cy="500" r="6" fill="var(--mx-lav)" />
      </g>
      {/* grass blades */}
      <g stroke="#5d9d7d" strokeWidth="5" strokeLinecap="round" fill="none">
        <path d="M160 480c0-12 4-20 10-26" />
        <path d="M178 482c0-14 6-24 14-30" />
        <path d="M1300 470c0-12 4-20 10-26" />
        <path d="M1320 472c0-14 6-24 14-30" />
      </g>
    </svg>
  )
}

/* ------------------------------------------------------------ schoolhouse - */
export function Schoolhouse({ className, style }: SvgProps) {
  return (
    <svg className={className} style={style} viewBox="0 0 420 340" aria-hidden="true" focusable="false">
      {/* flag pole */}
      <rect x="206" y="8" width="6" height="58" rx="3" fill="var(--mx-peach-deep)" />
      <path d="M212 12c14-8 30-2 44 4v26c-14-6-30-12-44-4V12Z" fill="var(--mx-lav)" />
      {/* roof — exact pink */}
      <path d="M60 150 210 58l150 92c4 3 2 10-4 10H64c-6 0-8-7-4-10Z" fill="var(--mx-pink)" />
      {/* body */}
      <rect x="86" y="156" width="248" height="130" rx="12" fill="#fffdf8" />
      <rect x="86" y="156" width="248" height="26" rx="12" fill="var(--mx-peach)" opacity="0.6" />
      {/* door */}
      <path d="M186 286v-52a24 24 0 0 1 48 0v52Z" fill="var(--mx-sky)" />
      <circle cx="224" cy="262" r="3.5" fill="var(--sc-ink)" />
      {/* windows */}
      <rect x="112" y="196" width="46" height="44" rx="10" fill="#dff1fd" stroke="var(--mx-sky-deep)" strokeWidth="4" />
      <rect x="262" y="196" width="46" height="44" rx="10" fill="#dff1fd" stroke="var(--mx-sky-deep)" strokeWidth="4" />
      <line x1="135" y1="196" x2="135" y2="240" stroke="var(--mx-sky-deep)" strokeWidth="3" />
      <line x1="285" y1="196" x2="285" y2="240" stroke="var(--mx-sky-deep)" strokeWidth="3" />
      {/* sun plaque */}
      <circle cx="210" cy="186" r="18" fill="var(--mx-peach)" />
      <circle cx="204" cy="180" r="5" fill="#fff0cd" />
      {/* bushes */}
      <path d="M52 286c0-16 12-26 28-26 8-8 24-8 32 0 16 0 28 10 28 26Z" fill="var(--mx-mint)" />
      <path d="M280 286c0-14 10-22 24-22 7-7 20-7 26 0 14 0 24 8 24 22Z" fill="#6aa887" />
      {/* path */}
      <path d="M186 320c6-12 18-20 24-20s18 8 24 20l10 20H176Z" fill="#f3e8d3" />
      {/* stepping stones */}
      <ellipse cx="210" cy="330" rx="14" ry="4" fill="#d8cbb6" />
    </svg>
  )
}

/* -------------------------------------------------------------- butterfly - */
export function Butterfly({ className, style, color = 'var(--mx-pink)' }: SvgProps & { color?: string }) {
  return (
    <svg className={className} style={style} viewBox="0 0 60 60" aria-hidden="true" focusable="false">
      <path d="M30 30c-8-14-22-16-26-8-3 7 4 14 12 14-6 6-4 14 4 14 6 0 9-8 10-20Z" fill={color} />
      <path d="M30 30c8-14 22-16 26-8 3 7-4 14-12 14 6 6 4 14-4 14-6 0-9-8-10-20Z" fill={color} opacity="0.8" />
      <rect x="27" y="22" width="6" height="22" rx="3" fill="var(--sc-ink)" />
      <path d="M27 20c-3-6-8-8-10-8M33 20c3-6 8-8 10-8" stroke="var(--sc-ink)" strokeWidth="2.5" fill="none" strokeLinecap="round" />
    </svg>
  )
}

/* --------------------------------------------------------- program motifs - */
export function ProgramArt({ variant, className, style }: SvgProps & { variant: 'toddler' | 'playgroup' | 'tka' | 'tkb' }) {
  /* the four program panels run the palette in order:
     toddler pink → playgroup peach → TK A mint → TK B sky. */
  const scenes = {
    toddler: {
      sky: '#ffdcea',
      hill: 'var(--mx-pink)',
      hill2: '#f084af',
      motif: (
        <g>
          {/* stacking blocks */}
          <rect x="168" y="96" width="64" height="64" rx="10" fill="var(--mx-peach)" />
          <rect x="186" y="52" width="64" height="64" rx="10" fill="var(--mx-mint)" />
          <rect x="150" y="30" width="44" height="44" rx="9" fill="var(--mx-sky)" />
          <circle cx="200" cy="128" r="12" fill="#fffdf8" opacity="0.85" />
          <circle cx="218" cy="84" r="10" fill="#fffdf8" opacity="0.85" />
        </g>
      ),
    },
    playgroup: {
      sky: '#ffe7bf',
      hill: 'var(--mx-peach)',
      hill2: '#f3ba6b',
      motif: (
        <g>
          {/* paintbrush & splash */}
          <path d="M96 118c22 10 60 10 86-4 14-8 34-6 44 4 10 11 4 24-10 26-18 2-42 2-64-2-26-4-70-14-56-24Z" fill="var(--mx-mint)" opacity="0.9" />
          <rect x="236" y="38" width="14" height="74" rx="7" transform="rotate(24 243 75)" fill="var(--mx-pink-deep)" />
          <path d="M254 40c8-12 22-16 30-12 6 4 4 12-4 16-10 5-20 4-26-4Z" fill="var(--mx-pink)" />
          <circle cx="130" cy="52" r="10" fill="#fffdf8" opacity="0.8" />
          <circle cx="160" cy="38" r="6" fill="#fffdf8" opacity="0.7" />
        </g>
      ),
    },
    tka: {
      sky: '#dcf3e9',
      hill: '#a9dcc3',
      hill2: '#8aceb0',
      motif: (
        <g>
          {/* ABC blocks — pastel fills carry dark ink letters */}
          <g fontFamily="'Nunito', system-ui, sans-serif" fontWeight="800" fontSize="40" fill="var(--sc-ink)" textAnchor="middle">
            <rect x="140" y="70" width="56" height="56" rx="10" fill="var(--mx-pink)" />
            <text x="168" y="112">A</text>
            <rect x="204" y="56" width="56" height="56" rx="10" fill="var(--mx-sky)" />
            <text x="232" y="98">B</text>
            <rect x="266" y="76" width="56" height="56" rx="10" fill="var(--mx-lav)" />
            <text x="294" y="118">C</text>
          </g>
        </g>
      ),
    },
    tkb: {
      sky: '#d6ebfd',
      hill: 'var(--mx-sky)',
      hill2: '#5fb4f4',
      motif: (
        <g>
          {/* kite */}
          <path d="M230 26l38 30-38 30-38-30 38-30Z" fill="var(--mx-lav)" />
          <path d="M230 26l38 30h-38Z" fill="var(--mx-pink)" />
          <path d="M230 86c-4 22 8 34-2 52" stroke="var(--sc-ink)" strokeWidth="3" fill="none" strokeLinecap="round" strokeDasharray="2 8" />
          <path d="M226 118l-12-4 10-8M230 132l-12-2 9-9" stroke="var(--mx-peach-deep)" strokeWidth="4" fill="none" strokeLinecap="round" />
          <circle cx="130" cy="46" r="10" fill="#fffdf8" opacity="0.8" />
        </g>
      ),
    },
  }
  const s = scenes[variant]
  return (
    <svg className={className} style={style} viewBox="0 0 400 176" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      <rect width="400" height="176" fill={s.sky} />
      <circle cx="46" cy="34" r="20" fill="#fffdf8" opacity="0.6" />
      <circle cx="356" cy="24" r="14" fill="#fffdf8" opacity="0.5" />
      <path d="M0 120 C 80 96 160 96 220 112 C 290 130 350 110 400 120 L400 176 L0 176 Z" fill={s.hill} />
      <path d="M0 146 C 100 128 220 130 300 144 C 350 152 380 146 400 148 L400 176 L0 176 Z" fill={s.hill2} />
      {s.motif}
    </svg>
  )
}

/* ---------------------------------------------------------------- lantern - */
export function Lantern({ className, style }: SvgProps) {
  return (
    <svg className={className} style={style} viewBox="0 0 120 150" aria-hidden="true" focusable="false">
      <rect x="52" y="4" width="16" height="10" rx="5" fill="var(--mx-lav)" />
      <line x1="60" y1="14" x2="60" y2="26" stroke="var(--mx-lav)" strokeWidth="5" strokeLinecap="round" />
      <path d="M28 44c0-10 14-18 32-18s32 8 32 18v56c0 16-14 26-32 26s-32-10-32-26V44Z" fill="var(--mx-peach)" />
      <path d="M28 44c0-10 14-18 32-18s32 8 32 18v4H28v-4Z" fill="#f2b968" />
      <ellipse cx="60" cy="86" rx="16" ry="24" fill="#fff0cd" />
      <ellipse cx="60" cy="90" rx="8" ry="14" fill="#fffdf8" />
      <g stroke="#f2b968" strokeWidth="4" strokeLinecap="round">
        <line x1="40" y1="50" x2="40" y2="112" />
        <line x1="60" y1="48" x2="60" y2="122" />
        <line x1="80" y1="50" x2="80" y2="112" />
      </g>
      <rect x="46" y="122" width="28" height="10" rx="5" fill="var(--mx-lav)" />
    </svg>
  )
}

/* -------------------------------------------------------------- sprout --- */
export function Sprout({ className, style }: SvgProps) {
  return (
    <svg className={className} style={style} viewBox="0 0 60 60" aria-hidden="true" focusable="false">
      <path d="M30 50c0-14 0-24 0-30" stroke="var(--mx-mint-deep)" strokeWidth="5" strokeLinecap="round" fill="none" />
      <path d="M30 22c-10 0-18-6-20-16 10 0 18 6 20 16Z" fill="#62cfa0" />
      <path d="M30 22c10 0 18-6 20-16-10 0-18 6-20 16Z" fill="var(--mx-mint)" />
      <path d="M30 34c-8 0-14-4-16-12 8 0 14 4 16 12Z" fill="#c9f2dd" />
      <path d="M14 52c4-6 10-8 16-8s12 2 16 8Z" fill="var(--mx-pink)" />
    </svg>
  )
}

/* ------------------------------------------------- paper-cut wave edges --- */
const WAVE_D = 'M0 40 C 120 8 260 62 420 40 C 580 18 720 60 880 42 C 1040 24 1180 58 1320 40 C 1380 32 1420 36 1440 40 L1440 80 L0 80 Z'

export function PaperEdge({ className, style }: SvgProps) {
  return (
    <div className={`paper-edge ${className ?? ''}`} style={style} aria-hidden="true">
      <svg viewBox="0 0 1440 80" preserveAspectRatio="none">
        <path d={WAVE_D} fill="currentColor" />
      </svg>
    </div>
  )
}

/* ------------------------------------------------------- educator avatar -- */
export function EducatorBadge({ initials, tone, className, style }: SvgProps & { initials: string; tone: number }) {
  /* deep palette companions in order — all carry white-ish ink at AA,
     under the same top-light sheen every pastel surface shares */
  const tones = [
    'var(--mx-pink-deep)',
    'var(--mx-peach-deep)',
    'var(--mx-mint-deep)',
    'var(--mx-sky-deep)',
    'var(--mx-lav-deep)',
  ]
  const bg = tones[tone % tones.length]
  return (
    <span
      className={`edu-mono ${className ?? ''}`}
      style={{
        background: `var(--mx-sheen), linear-gradient(150deg, ${bg}, color-mix(in oklab, ${bg} 74%, var(--sc-ink)))`,
        ...style,
      }}
      aria-hidden="true"
    >
      {initials}
    </span>
  )
}
