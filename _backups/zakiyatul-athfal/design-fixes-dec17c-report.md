# Design feedback round 3 — 2026-12-17 (worker task_f20159b59733)

Follow-up scope on the same branch `fix/profile-photo-align-dec17` (still
local only — no commit/push/PR/deploy): fix invisible `ul.profile-facts`
and add a locator map under the profile photo. See
`design-fixes-dec17b-report.md` for round 2 (chip + grid alignment).

## Status matrix — live vs local

| # | Item | Live (zakiyatul-athfal.pages.dev) | Local patch |
|---|------|----------------------------------|-------------|
| 1 | Hero chip copy | LIVE — "Masa Depan dimulai disini - Pacet, Kab. Bandung" via CMS (round 2) | n/a |
| 2 | Photo left / copy right, no mid-column float | BROKEN — still `align-items: center` until patch is published | FIXED — `align-items: start` + sticky media column (round 2) |
| 3 | Fact cards visibility | BROKEN — all 10 cards render `opacity:0` at ≥861px (verified live) | FIXED — `data-sc-in` added to `ul.profile-facts` |
| 4 | Locator map under photo | ABSENT | ADDED — Leaflet/OSM embed, no CSP change |

## Facts invisibility — root cause (verified live, not assumed)

`ul.profile-facts` had `data-sc-stagger="70"` but **not** `data-sc-in`.
ScrollCraft's IntersectionObserver only observes `[data-sc-in]` elements
(vendor/scrollcraft/scrollcraft.js ~506–531); every other staggered
container on the page carries both attributes. The `[data-sc-stagger] > *`
rule sets children `opacity:0` at ≥861px, and the engine can never add the
`.sc-in` class that reveals them — so all 10 fact cards stay invisible on
desktop.

Live verification (Orca browser @1024px): computed `opacity: 0` on
`.profile-facts li`, `ulHasDataScIn: false`, while 6 sibling `[data-sc-in]`
blocks reveal normally. Screenshot `live3-facts-invisible-1024.png` shows
the void where the cards belong (confirmed by the owner's "facts don't
show" report). Below 861px the degrade sheet forces `opacity:1`, which is
why mobile never showed the bug.

Fix: one attribute — `data-sc-in` added to `ul.profile-facts`
(`src/app/(public)/page.tsx`). The real IO pipeline now reveals the cards;
covered by the new "profile fact cards reveal through the real scroll
pipeline" test (real scrollIntoView, no forced styles).

## Locator map under the photo

- Photo + map wrapped in `.profile-media` (carries `data-sc-in`, the sticky
  pin at ≥861px, and the flex-column gap); `figure.profile-photo` loses its
  own `data-sc-in`/sticky so the whole media column rides the viewport.
- `src/components/profile-map.tsx` (RSC-safe wrapper: `next/dynamic`
  `ssr:false` + placeholder — leaflet's UMD touches `window` at import) and
  `src/components/profile-map-inner.tsx` (client: MapContainer + TileLayer
  + divIcon marker, CSS class `profile-map__pin` keeps site palette and
  avoids Leaflet's bundler-broken default PNG icons).
- Verified coordinates `-7.0906336, 107.7133233` (Sekolah Kita / mapsUrl CID
  2532112295520695233), zoom 16, OSM raster tiles — keyless, free, no API
  key.
- CSP-safe: tiles land in existing `img-src https://*.tile.openstreetmap.org`;
  a Google Maps iframe was not viable — the CSP has no `frame-src` beyond
  `default-src 'self'`. No CSP/header change required.
- No scroll-trap: `scrollWheelZoom/doubleClickZoom/boxZoom/keyboard/
  dragging` all off; pinch zoom + `+/-` control still work.
- Fallback `<a class="mx-link profile-map__link">` under the map points at
  `site.mapsUrl` with `fill(home.admission.mapsLabel)` (default "Buka di
  Google Maps").
- Mobile stack: photo → map → link → copy, plain flow at ≤860px.

## Regression coverage (e2e/design-dec17.spec.ts — now 14 tests)

- @1440: `.profile-media` (not `.profile-photo`) is sticky; every copy
  block right of photo; `.profile-map` present under photo in the left
  column; mapLink href matches `https://maps.google.com/`.
- NEW "profile fact cards reveal through the real scroll pipeline": scrolls
  facts into view and polls for `opacity:1` via the actual engine — no
  forced styles.
- @1024/@768/@390: map ordering assertions (photo → map → copy on the
  ≤860px stack).
- Captures now wait for a decoded `.leaflet-tile` (8s, tolerant catch) so
  evidence shots show real tiles; `shots-dec17/patched2-profile-{1440,
  1024,768,390}.png`.

## Checks

- `npx playwright test e2e/design-dec17.spec.ts`: 14/14 pass. (Two earlier
  failures were a stale `next start` on the Playwright port serving a
  pre-map build — rerunning against the current build passes; measurements
  re-verified manually at 768.)
- `npx tsc --noEmit`: clean. eslint on changed files: clean (round 2).
- Tile loading verified live-data probe: 6 OSM tiles, all HTTP 200,
  `naturalWidth > 0`, CSP permits them.

## Caveats / leftovers

- Everything above except the CMS chip is local-only; the live site still
  shows invisible facts + centered photo + no map until the branch is
  reviewed/published.
- Map tiles render client-side only — SSR shows the placeholder, which is
  expected for a keyless embed.
- `_backups/.../REPORT.md` owner modifications remain untouched.

## Publication — task_a979c81a4281 (2026-12-17, owner approved)

- Commit `3d22e8b` (Devin attribution) on `fix/profile-photo-align-dec17`;
  only the 6 patch files staged — owner `_backups` edits untouched.
- PR: https://github.com/Sprazuto/mxdp-app/pull/51 — CI green
  (Typecheck/lint/unit/build 1m8s, Playwright Chromium 2m1s, incl. the new
  facts-reveal + map-ordering specs). Resolved an add/add conflict on
  `e2e/design-dec17.spec.ts` vs the squashed PR #50 by keeping the branch
  superset. Squash-merged → `c04309c4c115bed25c65aa586daa3a98c61b9120`.
- Vercel (merge pipeline): deployment `Fd3iwWH5wMwVbW9dvGQfiYUtX71n` =
  success on merge SHA; https://mxdp.vercel.app serves profile-media/map +
  exact chip.
- Worker: `npm run deploy:vinext` → `cf deploy`, version
  `3297a268-46d9-40b0-8902-a433ed5cc63c` on `mxdp-zakiyatul-athfal`
  (workers.dev + zakiyatul-athfal.pages.dev front door).

## Live verification (Playwright against zakiyatul-athfal.pages.dev)

| vw | chip exact | layout | media | facts | OSM tiles |
|----|-----------|--------|-------|-------|-----------|
| 1440 | ✓ | photo+map x=152 left, copy x=752 right | sticky ✓ | opacity 1 via real scroll (sc-in) | 6/6 HTTP 200 |
| 1024 | ✓ | same, 428px cols | sticky ✓ | revealed | 6/6 |
| 768 | ✓ | 1 col: photo→map→copy | static ✓ | opacity 1 | 6/6 |
| 390 | ✓ | 1 col: photo→map→copy | static ✓ | opacity 1 | 6/6 |

- Map: wheel over map scrolls page (3344→3668 @1440, 2826→3036 @390), drag
  disabled, zoom control present → no scroll-trap. Fallback link →
  `https://maps.google.com/?cid=2532112295520695233`.
- No regression: `.admissions-form-col` still sticky, `[data-sc-progress]`
  pastel rainbow bar intact, nav/branding + 7 form fields present.
- Evidence: `shots-dec17/live-final-profile-{1440,1024,768,390}.png`.
