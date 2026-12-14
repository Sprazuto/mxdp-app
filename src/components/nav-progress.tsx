'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useRef, useState } from 'react'

/* The App Router exposes no global "navigating" signal, so a capture-phase
   click listener starts the bar for unmodified left clicks on internal
   page-changing anchors. It clears when the route actually commits
   (pathname/searchParams), on popstate (back/forward), and via a failsafe
   timeout so a failed navigation can never wedge it. Hash-only anchors,
   external links, downloads, new-tab and modified clicks are skipped. */
const FAILSAFE_MS = 8000

/* useSearchParams must sit under a Suspense boundary or statically rendered
   pages deopt to client rendering at build time. */
export function NavProgress() {
  return (
    <Suspense fallback={null}>
      <NavProgressInner />
    </Suspense>
  )
}

function NavProgressInner() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [pending, setPending] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  /* Route committed → clear. Render-phase adjustment (not an effect) so the
     bar drops in the same paint as the new page. */
  const routeKey = `${pathname}?${searchParams.toString()}`
  const [seenKey, setSeenKey] = useState(routeKey)
  if (seenKey !== routeKey) {
    setSeenKey(routeKey)
    setPending(false)
    /* The failsafe timer may still fire after this — it only re-clears an
       already-false flag, which is a no-op. */
  }

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const anchor = (e.target as Element).closest?.('a[href]') as HTMLAnchorElement | null
      if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return
      const url = new URL(anchor.href, location.href)
      if (url.origin !== location.origin) return
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return
      if (url.pathname === location.pathname && url.search === location.search) return
      setPending(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setPending(false), FAILSAFE_MS)
    }
    const onPop = () => setPending(false)
    document.addEventListener('click', onClick, true)
    window.addEventListener('popstate', onPop)
    return () => {
      document.removeEventListener('click', onClick, true)
      window.removeEventListener('popstate', onPop)
      clearTimeout(timer.current)
    }
  }, [])

  return <span className="nav-progress" aria-hidden="true" data-pending={pending || undefined} />
}
