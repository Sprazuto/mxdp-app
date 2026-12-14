import { NextResponse, type NextRequest } from 'next/server'
import {
  PARENT_SET_PASSWORD_PATH,
  sanitizeParentNext,
} from '@/lib/parent/access'

/* The set-password page moved to the public /pendaftaran/atur-sandi route —
   keep old links/bookmarks working with a real 307 (a page-level redirect
   only streams a meta-refresh). Anonymous visitors never reach this:
   proxy.ts gates /dasbor/* to the login page first. */
export function GET(request: NextRequest) {
  const next = sanitizeParentNext(request.nextUrl.searchParams.get('next'))
  const target = new URL(PARENT_SET_PASSWORD_PATH, request.url)
  target.searchParams.set('next', next)
  return NextResponse.redirect(target, 307)
}
