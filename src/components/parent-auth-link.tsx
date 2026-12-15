'use client'

import { NavLink as Link } from '@/components/nav-link'
import { useSyncExternalStore } from 'react'
import { LayoutDashboard, LogIn } from 'lucide-react'
import { PARENT_DASHBOARD_PATH, PARENT_LOGIN_PATH } from '@/lib/parent/access'

/* Supabase keeps the session in a browser-readable cookie (httpOnly: false
   so createBrowserClient can pick it up): `sb-<project-ref>-auth-token`,
   split into numbered chunks when it overflows one cookie. Presence is only
   an optimistic hint — /dasbor re-verifies the session server-side, so a
   stale cookie degrades to a redirect back to the login page. */
const AUTH_COOKIE = /^sb-[a-z0-9]+-auth-token(\.\d+)?$/i

function hasSessionCookie(): boolean {
  return document.cookie
    .split(';')
    .some((part) => AUTH_COOKIE.test(part.split('=')[0].trim()))
}

const subscribeNoop = () => () => {}

/* Public chrome stays prerendered and anonymous: the server snapshot always
   renders 'Masuk' and only the hydrated client reveals 'Dasbor' when a
   session cookie exists, so no account state enters the shared HTML. */
export function ParentAuthLink({
  className,
  onNavigate,
}: {
  className?: string
  onNavigate?: () => void
}) {
  const signedIn = useSyncExternalStore(
    subscribeNoop,
    hasSessionCookie,
    () => false
  )
  return (
    <Link
      href={signedIn ? PARENT_DASHBOARD_PATH : PARENT_LOGIN_PATH}
      className={className}
      onClick={onNavigate}
    >
      {signedIn ? (
        <LayoutDashboard aria-hidden="true" />
      ) : (
        <LogIn aria-hidden="true" />
      )}
      {signedIn ? 'Dasbor' : 'Masuk'}
    </Link>
  )
}
