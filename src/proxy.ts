import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { isAdminEmail } from '@/lib/admin/access'
import {
  AUTH_CONFIRM_PATH,
  PARENT_DASHBOARD_PATH,
  PARENT_LOGIN_PATH,
  PARENT_SET_PASSWORD_PATH,
  sanitizeParentNext,
} from '@/lib/parent/access'

/* Optimistic gates: refreshes the Supabase session cookie and redirects
   obvious unsigned/wrong-role visitors early. This is not the
   authorization boundary — every page and server action re-verifies
   (requireAdmin / requireParent), and service-role reads happen only
   after those checks. */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const isAdmin = pathname.startsWith('/admin')
  const isAdminLogin = pathname === '/admin/login'
  const isStaf = pathname === '/staf' || pathname.startsWith('/staf/')
  const isStafLogin = pathname === '/staf/login'
  const isParentLogin = pathname === PARENT_LOGIN_PATH
  const isDashboard =
    pathname === PARENT_DASHBOARD_PATH || pathname.startsWith(`${PARENT_DASHBOARD_PATH}/`)
  const isSetPassword = pathname === PARENT_SET_PASSWORD_PATH

  /* The admin-issued set-password link lands on /pendaftaran/atur-sandi
     carrying token_hash+type — hand the whole query to /auth/confirm with
     a real 307 (a page-level redirect() would only stream a meta-refresh).
     This runs before everything: anonymous parents NEED the forward to
     reach the session-minting redemption, scanners get a cheap bounce, and
     no Supabase call is spent on it. */
  if (
    isSetPassword &&
    (request.nextUrl.searchParams.has('token_hash') ||
      request.nextUrl.searchParams.has('type'))
  ) {
    const target = new URL(AUTH_CONFIRM_PATH, request.url)
    target.search = request.nextUrl.search
    return NextResponse.redirect(target, 307)
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anonKey) {
    if (isAdminLogin || isStafLogin || isParentLogin) return NextResponse.next()
    const target = isAdmin
      ? '/admin/login?error=config'
      : isStaf
        ? '/staf/login?error=config'
        : `${PARENT_LOGIN_PATH}?error=config`
    return NextResponse.redirect(new URL(target, request.url))
  }

  let response = NextResponse.next({ request })
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        )
      },
    },
  })

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (isAdmin) {
    if (isAdminLogin) {
      if (user && isAdminEmail(user.email)) {
        return NextResponse.redirect(new URL('/admin', request.url))
      }
      return response
    }
    if (!user) {
      return NextResponse.redirect(new URL('/admin/login?error=auth', request.url))
    }
    if (!isAdminEmail(user.email)) {
      return NextResponse.redirect(new URL('/admin/login?error=forbidden', request.url))
    }
    return response
  }

  /* Staff portal: the edge can only check "signed in?" — whether the user
     is actually a staff member requires the staff-table lookup, which
     requireStaff does on every page and action (the real boundary). */
  if (isStaf) {
    if (isStafLogin) {
      if (user) {
        const next = request.nextUrl.searchParams.get('next')
        const target = next && next.startsWith('/staf') ? next : '/staf'
        return NextResponse.redirect(new URL(target, request.url))
      }
      return response
    }
    if (!user) {
      const next = pathname === '/staf' ? '' : `?next=${encodeURIComponent(pathname)}`
      return NextResponse.redirect(new URL(`/staf/login${next}`, request.url))
    }
    return response
  }

  // Parent portal paths: /pendaftaran/masuk and /dasbor.
  if (isParentLogin) {
    if (user) {
      const next = sanitizeParentNext(request.nextUrl.searchParams.get('next'))
      return NextResponse.redirect(new URL(next, request.url))
    }
    return response
  }
  /* Token-free /pendaftaran/atur-sandi is the set-password FORM — same
     optimistic anonymous bounce as /dasbor (the page's own requireParent +
     grant check remains the real boundary). */
  if ((isDashboard || isSetPassword) && !user) {
    return NextResponse.redirect(
      new URL(`${PARENT_LOGIN_PATH}?next=${PARENT_DASHBOARD_PATH}`, request.url)
    )
  }
  return response
}

export const config = {
  matcher: [
    '/admin/:path*',
    '/staf/:path*',
    '/dasbor/:path*',
    '/pendaftaran/masuk',
    '/pendaftaran/atur-sandi',
  ],
}
