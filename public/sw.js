/* MXDP service worker — installable PWA + offline shell.

   Strategies:
   - Navigations (HTML): network-first, never stored — on failure the
     precached /offline.html shell answers. No page HTML ever enters a
     cache, so /admin, /studio, /auth, /dasbor, form results and any
     personalised page can never be replayed to a later visitor.
   - Immutable-ish statics (/​_next/static, /icons, /logo.png): cache-first.
     These URLs are content-hashed or versioned by us.
   - Unversioned statics (/​scrollcraft/*) and public Sanity CDN images:
     stale-while-revalidate — instant paint, refreshed in background, so
     new content always wins within one visit.
   - /api/*, non-GET, and anything else: passed straight through — the
     worker never intercepts them.

   Updates: a byte-different sw.js installs, precaches, skipWaiting()s and
   claims clients on activate, then deletes every cache not in this
   version's allowlist. Because HTML is never cached, the new worker can
   never wedge old markup — bump SW_VERSION whenever SHELL/STATIC lists
   change. */

const SW_VERSION = 'v1'
const SHELL_CACHE = `mxdp-shell-${SW_VERSION}`
const STATIC_CACHE = `mxdp-static-${SW_VERSION}`
const SWR_CACHE = `mxdp-swr-${SW_VERSION}`
const CACHES = [SHELL_CACHE, STATIC_CACHE, SWR_CACHE]

const OFFLINE_URL = '/offline.html'
const SHELL_ASSETS = [OFFLINE_URL, '/icons/icon-192.png']

const CACHE_FIRST = [/^\/_next\/static\//, /^\/icons\//, /^\/logo\.png$/]
const REVALIDATE = [/^\/scrollcraft\//]
const REVALIDATE_HOSTS = ['cdn.sanity.io']
const SWR_MAX_ENTRIES = 80

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('mxdp-') && !CACHES.includes(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  )
})

function isCacheable(response) {
  return response && (response.ok || response.type === 'opaque')
}

async function trimCache(cache, max) {
  const keys = await cache.keys()
  if (keys.length <= max) return
  await Promise.all(keys.slice(0, keys.length - max).map((k) => cache.delete(k)))
}

function cacheFirst(request) {
  return caches.open(STATIC_CACHE).then((cache) =>
    cache.match(request).then(
      (hit) =>
        hit ||
        fetch(request).then((res) => {
          if (isCacheable(res)) cache.put(request, res.clone())
          return res
        })
    )
  )
}

function staleWhileRevalidate(request) {
  return caches.open(SWR_CACHE).then((cache) =>
    cache.match(request).then((hit) => {
      const refresh = fetch(request)
        .then((res) => {
          if (isCacheable(res)) {
            cache.put(request, res.clone()).then(() => trimCache(cache, SWR_MAX_ENTRIES))
          }
          return res
        })
        .catch(() => hit)
      return hit || refresh
    })
  )
}

function networkFirstNavigation(request) {
  return fetch(request).catch(() =>
    caches.match(OFFLINE_URL, { cacheName: SHELL_CACHE })
  )
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)

  /* API routes are never intercepted — mutations and JSON must always hit
     the network. */
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/'))
    return

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request))
    return
  }

  if (url.origin === self.location.origin) {
    if (CACHE_FIRST.some((re) => re.test(url.pathname))) {
      event.respondWith(cacheFirst(request))
    } else if (REVALIDATE.some((re) => re.test(url.pathname))) {
      event.respondWith(staleWhileRevalidate(request))
    }
    return
  }

  if (REVALIDATE_HOSTS.includes(url.hostname)) {
    event.respondWith(staleWhileRevalidate(request))
  }
})
