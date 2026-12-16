/* Fixed-origin reverse proxy: serves zakiyatul-athfal.pages.dev by forwarding
   every request to the SSR Worker. The Pages project holds no secrets — the
   upstream Worker keeps all env bindings.

   - X-Forwarded-Host/Proto tell upstream code the public origin (Next's
     server-action Origin check honors x-forwarded-host).
   - Absolute Location headers built from upstream's request.url are re-homed
     to the public host so redirects never bounce users to workers.dev.
   - Inbound requests carry redirect: 'manual', so upstream 3xx responses
     stay browser-visible instead of being followed server-side. */
const UPSTREAM_ORIGIN = 'https://mxdp-zakiyatul-athfal.umikami.workers.dev'

export default {
  async fetch(request) {
    const url = new URL(request.url)
    const upstream = new URL(url.pathname + url.search, UPSTREAM_ORIGIN)
    const proxied = new Request(upstream.toString(), request)
    proxied.headers.set('x-forwarded-host', url.host)
    proxied.headers.set('x-forwarded-proto', url.protocol.replace(':', ''))
    proxied.headers.set('cf-pages-proxy', '1')
    /* Canonicalize OUR public origin onto the upstream one so upstream CSRF
       and server-action Origin checks (which compare against request.url's
       origin) see a same-site request. Only this exact host is rewritten —
       any foreign Origin passes through unchanged and is still rejected. */
    if (request.headers.get('origin') === url.origin) {
      proxied.headers.set('origin', UPSTREAM_ORIGIN)
    }

    const response = await fetch(proxied)
    const location = response.headers.get('location')
    if (!location || !location.startsWith(UPSTREAM_ORIGIN)) return response

    const out = new Response(response.body, response)
    out.headers.set(
      'location',
      `https://${url.host}${location.slice(UPSTREAM_ORIGIN.length)}`
    )
    return out
  },
}
