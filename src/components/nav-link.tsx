'use client'

import Link, { useLinkStatus } from 'next/link'
import { useEffect, useRef } from 'react'
import type { ComponentProps } from 'react'

/* useLinkStatus only works in a descendant of <Link>, so the pending state
   lives in this fixed-size hint child. It toggles data-pending + aria-busy on
   the parent anchor: CSS then dims it, shows the dot, and drops
   pointer-events — which also dedupes repeat clicks while navigation is in
   flight. Pending always resolves on success/error, so the link never traps. */
function PendingHint() {
  const { pending } = useLinkStatus()
  const ref = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const anchor = ref.current?.closest('a')
    if (!anchor) return
    if (pending) {
      anchor.setAttribute('data-pending', '')
      anchor.setAttribute('aria-busy', 'true')
    } else {
      anchor.removeAttribute('data-pending')
      anchor.removeAttribute('aria-busy')
    }
    return () => {
      anchor.removeAttribute('data-pending')
      anchor.removeAttribute('aria-busy')
    }
  }, [pending])

  return <span ref={ref} className="navlink-hint" aria-hidden="true" data-pending={pending || undefined} />
}

export function NavLink({ children, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link {...props}>
      {children}
      <PendingHint />
    </Link>
  )
}
