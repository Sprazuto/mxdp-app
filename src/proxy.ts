import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { isAdminEmail } from '@/lib/admin/access'

/* Optimistic gate for /admin/*: refreshes the Supabase session cookie and
   redirects obvious non-admins early. This is not the authorization boundary —
   every admin page and server action re-verifies via requireAdmin(), and the
   service-role reads happen only after that check. */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const isLogin = pathname === '/admin/login'

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anonKey) {
    if (isLogin) return NextResponse.next()
    return NextResponse.redirect(new URL('/admin/login?error=config', request.url))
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

  if (isLogin) {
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

export const config = {
  matcher: '/admin/:path*',
}
