# Design feedback round 2 — 2026-12-17 (worker task_ff3ee44cdca1)

Scope: (1) hero chip copy → "Masa Depan dimulai disini - Pacet, Kab. Bandung";
(2) profile-grid complaint: "foto masih di tengah, teks di atas" on desktop.

Status: chip LIVE via CMS (allowed). CSS patch LOCAL ONLY on branch
`fix/profile-photo-align-dec17` — no commit/push/PR/deploy per instruction.

## Reproduction (live, Orca browser, real layout measurements)

`.profile-grid` computed `grid-template-columns` / bounding boxes on
https://zakiyatul-athfal.pages.dev/:

| vw   | columns              | photo x/w | copy x/w | order |
|------|----------------------|-----------|----------|-------|
| 1440 | 536px 536px          | 150/540   | 752/536  | photo left, copy right — BUT photo top ~426px below copy top |
| 1024 | 428.8px 428.8px      | 50/432    | 544/429  | same centering effect |
| 860  | 796px (1 col)        | 29/802    | 32/796   | stacked, photo first |
| 768  | 704px (1 col)        | 29/709    | 32/704   | stacked, photo first |
| 390  | 342.6px (1 col)      | 26/345    | 27/343   | stacked, photo first |

DOM on live is already `figure.profile-photo` → `div.sc-stack` with
label/h2/body/facts ALL inside the stack (nothing outside the grid, no
`order` overrides, no cascade conflict). Live stylesheet
(`/_next/static/css/Cz0gCVnQ.css`) contains both the `1fr 1fr` rule and the
`max-width:860px` single-column rule — deployment is current, not stale.

## Root cause

Not columns — the columns were already correct after PR #50 (which had moved
the stack breakpoint from ≤1060px to ≤860px). The complaint comes from
`align-items: center` on `.profile-grid`: the copy column is ~1262px tall vs
a ~408px photo at 1440, so the photo floats at the vertical middle with a
~426px void above it. On screen this reads exactly as "foto di tengah, teks
di atas" (verified: live2-profile-1440-before.png, live2-profile-1024-before.png).

Width angle ("identifikasi perbedaan lebar"): at ≤860px the layout is a
correct photo→text stack (owner complaint targets desktop); between
861–1060px PR #50 already switched from stack to side-by-side, which is the
width band where a tablet landscape/small window owner would most notice the
centering artifact after the fix went live.

## Patch (local only)

`src/app/globals.css` — minimal, 2 declarations + 1 media block:

- `.profile-grid`: `align-items: center` → `start` (tops align; photo no
  longer floats mid-column)
- `@media (min-width: 861px) .profile-photo { position: sticky; top:
  calc(var(--mx-header-h) + var(--sc-5)) }` — same pattern as
  `.admissions-form-col`; photo rides beside the tall facts column while
  scrolling, releases at section end. ≤860px stack unchanged (plain flow).

Verified empirically on the live page via injected styles before patching:
top alignment lands fig.top ≈ stack.top (3563 vs 3566) and the sticky pin
holds at ~93px viewport top through the section, releasing at the end.

## CMS chip (live)

- Backup: `_backups/zakiyatul-athfal/sanity-dataset-20261217-pre-hero-badge-pacet.json` (42 docs, verified: badge was "masa depan dimulai disini").
- `node scripts/update-hero-badge-pacet.mjs` patched ONLY `homePage.hero.badge`
  → "Masa Depan dimulai disini - Pacet, Kab. Bandung" (dataset shared by both
  sites — both update). No other hero/SEO/program fields touched.
- Live verified ~30s later via webhook revalidation: the served HTML chip now
  reads "Masa Depan dimulai disini - Pacet, Kab. Bandung".

## Regression coverage (e2e/design-dec17.spec.ts)

- @1440: 2 cols; fig.right ≤ stack.left; |fig.top − stack.top| < 40;
  position sticky; every real copy block (.sc-label, h2, .sc-body,
  .profile-facts) right of the photo; photo pins within section while
  scrolling.
- @1024: same structural assertions (2 cols, left/right, top-aligned).
- @768: 1 col; photo static, full width, above copy (fig.bottom ≤ stack.top).
- @390: 1 col; photo above copy; static; no horizontal overflow; form
  reachable (existing assertions kept).
- Chip assertion updated to the new exact copy.
- Screenshot captures @1440/1024/768/390 attached to the Playwright report
  (forced-reveal state, engine-timing independent); copies in
  `shots-dec17/patched-profile-*.png`.

## Checks

- `npm test`: 332/332 pass.
- `npx eslint` on changed files: clean. Full `npm run lint` OOMs traversing
  `.cloudflare/output` artifacts — pre-existing tooling gap, unrelated.
- `npx tsc --noEmit`: clean.
- `npx playwright test e2e/design-dec17.spec.ts`: 13/13 pass (after clearing
  stale `.next/cache/fetch-cache` and killing a leftover `next dev` on the
  Playwright port — both were serving pre-mutation badge data).

## Caveats / leftovers

- `next start` in the Orca embedded browser never hydrates (`__next_f`
  empty → ScrollCraft's afterInteractive script never injects); Playwright
  Chromium hydrates fine. Pre-existing environment quirk, not from this patch.
- Live chip is updated; the CSS patch needs review/publish by owner (no
  deploy done).
- `_backups/.../REPORT.md` was already modified before this task — untouched.
