/** @type {import('next').NextConfig} */

const isDev = process.env.NODE_ENV === 'development'

/* Static (nonce-free) CSP: 'unsafe-inline' in script-src/style-src is
   required because Next.js emits inline RSC/hydration scripts and next/font
   injects inline <style> tags; nonces would force every route dynamic.
   'unsafe-eval'/ws: are dev-only (React refresh/HMR);
   upgrade-insecure-requests is prod-only so http://localhost keeps working.
   core.sanity-cdn.com serves Sanity Studio's bridge script and
   design-system-static.sanity.io its Inter font — both required by the
   embedded Studio at /studio; exact origins, no wildcards.
   challenges.cloudflare.com serves the Turnstile api.js (script-src) and
   the widget iframe (frame-src) used by the admission forms. */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''} https://core.sanity-cdn.com https://challenges.cloudflare.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data: https://cdn.sanity.io https://*.tile.openstreetmap.org",
  "font-src 'self' data: https://design-system-static.sanity.io",
  `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.sanity.io wss://*.sanity.io${isDev ? ' ws:' : ''}`,
  "media-src 'self'",
  "frame-src 'self' https://challenges.cloudflare.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ['upgrade-insecure-requests']),
].join('; ')

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains',
  },
]

const nextConfig = {
  /* Streaming metadata renders resolved generateMetadata() tags into <body>
     for every UA NOT on this list — including Lighthouse (modern releases no
     longer send "Chrome-Lighthouse") and, in vinext, the client never re-homes
     them, so description/OG/canonical stay invisible to crawlers. Treating
     every UA as HTML-limited keeps metadata blocking inside <head> for all
     readers; the cost is the shell awaiting metadata resolution before
     flush, which the Sanity fetch cache (revalidate: 3600) keeps near zero. */
  htmlLimitedBots: '.*',
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  redirects() {
    return [
      /* Legacy /ppdb route — the admission form now lives on the homepage
         (#kunjung card). Keep old shared links working. */
      { source: '/ppdb', destination: '/#kunjung', permanent: true },
    ]
  },
  headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
      {
        source: '/auth/confirm',
        headers: [
          { key: 'Cache-Control', value: 'no-store' },
          {
            /* Do NOT add form-action or Referrer-Policy here: under the
               prod CSP's upgrade-insecure-requests, form-action 'self'
               upgrades 'self' to https and blocks the continue POST on
               http; no-referrer makes Chromium send Origin: null, which the
               POST handler's CSRF check rejects. */
            key: 'Content-Security-Policy',
            value: "default-src 'none'; style-src 'unsafe-inline'",
          },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
      {
        /* The set-password link lands here carrying the single-use token —
           never let the URL or the response ride in a cache or a Referer.
           (Global CSP stays: this route renders the real app form, unlike
           the bare /auth/confirm interstitial.) */
        source: '/pendaftaran/atur-sandi',
        headers: [
          { key: 'Cache-Control', value: 'no-store' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
      {
        source: '/admin/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
      {
        /* The worker script itself must revalidate on every load so an
           updated sw.js reaches clients promptly; public/ already defaults
           to max-age=0 on Vercel, this pins the same contract everywhere.
           Service-Worker-Allowed keeps the / scope explicit. */
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
      {
        /* scrollcraft assets are unversioned (no content hash), so immutable
           long-cache is unsafe; 1h browser cache + 1d SWR replaces the public/
           default of max-age=0 must-revalidate. */
        source: '/scrollcraft/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600, stale-while-revalidate=86400',
          },
        ],
      },
    ]
  },
}

export default nextConfig
