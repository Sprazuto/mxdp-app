# PWA Foundation

The site ships as an installable PWA on every client deploy. All pieces are
per-client aware via `getSite()` — no per-tenant config needed.

## Pieces

| Piece | Location | Notes |
| ----- | -------- | ----- |
| Web manifest | `src/app/manifest.ts` → `/manifest.webmanifest` | Dynamic route handler; name/short_name/theme follow the resolved site identity and `theme.sky` pastel anchor. `background_color` is the canvas `#fbf7f1`. |
| Icons | `public/icons/` | Generated from `public/logo.png` with `sips`: `icon-{192,512}` (purpose `any`, alpha kept), `maskable-{192,512}` (logo at ~66% inside the maskable safe zone on `#fbf7f1`), `apple-touch-icon.png` (180² padded). |
| Service worker | `public/sw.js` | Registered by `ServiceWorkerRegister` (`src/components/service-worker-register.tsx`) on `window.load`, production only. Scope `/`. |
| Offline shell | `public/offline.html` | Fully self-contained (inline CSS, only `/icons/icon-192.png`); precached by the worker. |
| Headers | `next.config.mjs` | `/sw.js` gets `Cache-Control: public, max-age=0, must-revalidate` + `Service-Worker-Allowed: /`. |

## Caching contract (`sw.js`)

- **Navigations (HTML): network-first, never stored.** On failure the
  offline shell answers. No page HTML enters any cache, so `/admin`,
  `/studio`, `/auth`, `/dasbor`, form results and personalised pages can
  never be replayed to another visitor.
- **`/_next/static/*`, `/icons/*`, `/logo.png`: cache-first.** Content-hashed
  or versioned by us.
- **`/scrollcraft/*` and `cdn.sanity.io` images: stale-while-revalidate**
  (SWR cache trimmed to 80 entries). Unversioned scrollcraft assets always
  refresh in background — new content wins within one visit.
- **`/api/*` and non-GET: never intercepted.**

## Update strategy

A byte-different `sw.js` installs on the next navigation, precaches the
shell, `skipWaiting()`s and `clients.claim()`s, then deletes every `mxdp-*`
cache outside the current `SW_VERSION`. Bump `SW_VERSION` when the precache
or strategy lists change. Because HTML is never cached, a new worker can
never serve stale markup.

## Verifying

- `e2e/pwa.spec.ts` covers manifest shape, meta tags, sw.js headers,
  registration, the offline fallback, and the never-cache contract.
- Chrome DevTools → Application → Manifest / Service Workers; Lighthouse
  PWA category should report installable.
- Live check: `curl -sI https://<host>/sw.js` and
  `curl -s https://<host>/manifest.webmanifest` on both fronts.
