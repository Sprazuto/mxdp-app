import type { Metadata } from 'next'
import { NavLink as Link } from '@/components/nav-link'
import { AlertCircle } from 'lucide-react'
import { getSite } from '@/lib/site-server'
import {
  getParentOnboardingState,
  requireParent,
} from '@/lib/parent/auth'
import { sanitizeParentNext } from '@/lib/parent/access'
import { SetPasswordForm } from '@/components/parent/SetPasswordForm'

/* Session + onboarding-grant verification on every render — never
   prerendered, never cacheable. */
export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite()
  return {
    title: 'Atur Kata Sandi — Dasbor Orang Tua',
    description: `Atur kata sandi akun dasbor orang tua ${site.name}.`,
    robots: 'noindex, nofollow',
  }
}

const first = (raw: string | string[] | undefined): string =>
  (Array.isArray(raw) ? raw[0] : raw) ?? ''

/* Public landing for the admin-issued set-password link.

   A URL carrying ?token_hash&type (the credential the admin generated and
   delivered by hand) never reaches this page — proxy.ts 307-forwards it
   to /auth/confirm first, keeping redemption in that route handler alone
   (the two-step staging keeps a link-preview GET from burning the
   single-use token). proxy.ts also bounces anonymous visitors to the
   login page before this renders.

   What renders here is the actual set-password form, gated on an
   authenticated session AND the signed onboarding grant that only
   /auth/confirm can stamp. */
export default async function SetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const params = await searchParams

  // Signed-in required first (same boundary as /dasbor) — then the
  // invite/recovery grant decides whether this account may set a password.
  await requireParent()
  const nextPath = sanitizeParentNext(first(params.next))
  const state = await getParentOnboardingState()

  return (
    <main id="konten" className="status-check">
      <div className="sc-wrap">
        <div className="status-check__lead">
          <span className="sc-label">Dasbor Orang Tua</span>
          <h1 className="sc-display sc-display--lg">Atur Kata Sandi</h1>
          <p className="sc-body">
            {state.kind === 'ready'
              ? 'Buat kata sandi baru untuk akun Anda. Setelah tersimpan, Anda langsung masuk ke dasbor.'
              : 'Sesi atur kata sandi Anda sudah tidak berlaku.'}
          </p>
        </div>
        <div className="form-card parent-auth__card">
          {state.kind === 'ready' ? (
            <>
              {/* Show whose password is being set — a borrowed/pre-existing
                  session must never quietly set a password for the wrong
                  account. */}
              <p className="form-note parent-sandi__account">
                Mengatur kata sandi untuk akun <strong>{state.user.email}</strong>
              </p>
              <SetPasswordForm next={nextPath} />
            </>
          ) : (
            <div className="form-state" role="alert">
              <span className="form-state__icon">
                <AlertCircle aria-hidden="true" />
              </span>
              <h2>Tautan sudah tidak berlaku</h2>
              <p>
                Tautan atur kata sandi hanya berlaku satu kali dan untuk waktu
                singkat setelah dibuka. Minta tautan baru ke sekolah — Anda
                tetap bisa masuk bila kata sandi lama masih berlaku.
              </p>
              <Link href="/dasbor" className="mx-link">
                Kembali ke dasbor
              </Link>
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
