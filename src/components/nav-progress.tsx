'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { Suspense, useLayoutEffect, useEffect, useSyncExternalStore } from 'react'

/* The one navigation/pending signal for the whole app. A tiny module store
   holds the bar phase so ANY source can drive it — Link clicks, the history
   patch below (which sits inside Next's own patch and therefore sees every
   router commit: router.push/replace, server-action redirects, external
   pushState), back/forward popstate, and SubmitButton wiring for server
   actions/fetches. The bar clears when the route actually commits
   (pathname/searchParams) or via a failsafe so it can never wedge. */
const FAILSAFE_MS = 8000
const DONE_MS = 600

type Phase = 'idle' | 'pending' | 'done'
let phase: Phase = 'idle'
const listeners = new Set<() => void>()
let failsafe: ReturnType<typeof setTimeout> | undefined
let doneTimer: ReturnType<typeof setTimeout> | undefined

function emit() {
  listeners.forEach((l) => l())
}
function setPhase(next: Phase) {
  if (phase !== next) {
    phase = next
    emit()
  }
}

export function startNavPending() {
  clearTimeout(doneTimer)
  setPhase('pending')
  clearTimeout(failsafe)
  failsafe = setTimeout(() => stopNavPending(), FAILSAFE_MS)
}

export function stopNavPending() {
  clearTimeout(failsafe)
  if (phase === 'pending') {
    setPhase('done')
    doneTimer = setTimeout(() => setPhase('idle'), DONE_MS)
  }
}

function subscribeNavPending(fn: () => void) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
export function getNavPendingPhase() {
  return phase
}

/* Route key of the last committed navigation — pushState targets and
   popstate destinations are compared against it so same-page anchors and
   same-URL history writes never trigger the bar. */
let committedRouteKey = ''

function keyFor(url: string | URL | null | undefined) {
  try {
    const u = new URL(url ?? location.href, location.href)
    return `${u.pathname}?${u.search}`
  } catch {
    return null
  }
}

/* Wraps a pending flag (useTransition/useFormStatus) so non-link work —
   server actions, fetches, filter navigations — drives the same bar. */
export function useNavPendingBridge(pending: boolean) {
  useEffect(() => {
    if (pending) startNavPending()
    return () => {
      if (pending) stopNavPending()
    }
  }, [pending])
}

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
  const barPhase = useSyncExternalStore(subscribeNavPending, getNavPendingPhase, getNavPendingPhase)
  const routeKey = `${pathname}?${searchParams.toString()}`

  /* Route committed → clear. useLayoutEffect runs before paint, so the bar
     drops in the same frame as the new page and committedRouteKey is only
     ever updated on a real commit. */
  useLayoutEffect(() => {
    committedRouteKey = routeKey
    if (phase === 'pending') stopNavPending()
  }, [routeKey])

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const anchor = (e.target as Element).closest?.('a[href]') as HTMLAnchorElement | null
      if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return
      const url = new URL(anchor.href, location.href)
      if (url.origin !== location.origin) return
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return
      if (`${url.pathname}?${url.search}` === committedRouteKey) return
      startNavPending()
    }
    const onPop = () => {
      /* popstate fires after the URL already moved: a different route key
         means back/forward is streaming new content → show the bar; the
         same key means a hash-only traversal or a cancelled nav → clear. */
      if (keyFor(undefined) === committedRouteKey) stopNavPending()
      else startNavPending()
    }
    /* Patching pushState/replaceState makes the bar router-driven: Next.js
       calls these on every internal navigation commit (router.push/replace,
       Link resolves, server-action redirects) and its own patch delegates to
       the previously installed function — ours — so we observe every commit.
       Same-destination pushes while pending are deduped by the key check. */
    const origPush = window.history.pushState
    const origReplace = window.history.replaceState
    window.history.pushState = function (data, unused, url) {
      const key = keyFor(url)
      if (key && key !== committedRouteKey) startNavPending()
      return origPush.call(this, data, unused, url)
    }
    window.history.replaceState = function (data, unused, url) {
      const key = keyFor(url)
      if (key && key !== committedRouteKey) startNavPending()
      return origReplace.call(this, data, unused, url)
    }
    document.addEventListener('click', onClick, true)
    window.addEventListener('popstate', onPop)
    return () => {
      window.history.pushState = origPush
      window.history.replaceState = origReplace
      document.removeEventListener('click', onClick, true)
      window.removeEventListener('popstate', onPop)
    }
  }, [])

  return (
    <span
      className="nav-progress"
      aria-hidden="true"
      data-pending={barPhase === 'pending' || undefined}
      data-completing={barPhase === 'done' || undefined}
    />
  )
}
