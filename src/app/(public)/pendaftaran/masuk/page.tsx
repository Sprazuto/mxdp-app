import type { Metadata } from 'next'
import { NavLink as Link } from '@/components/nav-link'
import { redirect } from 'next/navigation'
import { getSite } from '@/lib/site-server'
import { getParentSession } from '@/lib/parent/auth'
import { sanitizeParentNext } from '@/lib/parent/access'
import { ParentLoginForm } from '@/components/parent/ParentLoginForm'
import { isSupabaseConfigured } from '@/lib/supabase/client'

/* Reads the auth session (already-signed-in redirect) — never prerendered. */
export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite()
  return {
    title: 'Masuk — Dasbor Orang Tua',
    description: `Masuk ke dasbor orang tua ${site.name} untuk melihat pendaftaran PPDB yang tertaut ke akun Anda.`,
    robots: 'noindex, nofollow',
  }
}

const NOTICES: Record<string, string> = {
  auth: 'Silakan masuk untuk membuka dasbor orang tua.',
  config: 'Layanan belum dikonfigurasi. Hubungi pemilik situs.',
  /* /auth/confirm sends every token failure here — one generic message for
     malformed, expired, replayed and wrong-type links alike. */
  tautan:
    'Tautan atur kata sandi tidak valid atau sudah kedaluwarsa. Minta tautan baru ke sekolah.',
}

export default async function ParentLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const { next, error } = await searchParams
  const nextPath = sanitizeParentNext(Array.isArray(next) ? next[0] : next)
  const key = Array.isArray(error) ? error[0] : error
  const notice = key ? NOTICES[key] : undefined

  const session = await getParentSession()
  if (session.kind === 'user') redirect(nextPath)

  return (
    <main id="konten" className="status-check">
      <div className="sc-wrap">
        <div className="status-check__lead">
          <span className="sc-label">Dasbor Orang Tua</span>
          <h1 className="sc-display sc-display--lg">Masuk</h1>
          <p className="sc-body">
            Masuk dengan akun yang dibuatkan sekolah untuk melihat pendaftaran
            PPDB yang tertaut ke akun Anda.
          </p>
        </div>
        <div className="form-card parent-auth__card">
          {notice && (
            <p className="adm-notice" role="alert">
              {notice}
            </p>
          )}
          {isSupabaseConfigured() ? (
            <ParentLoginForm next={nextPath} />
          ) : (
            <p className="form-note">
              Mode demo: dasbor orang tua nonaktif — situs ini tidak terhubung
              ke database. Cek status pendaftaran tetap bisa dipakai.
            </p>
          )}
          <p className="form-note parent-auth__note">
            Belum punya akun atau lupa kata sandi? Tidak ada pendaftaran akun
            mandiri — akun dan tautan atur ulang kata sandi diterbitkan oleh
            sekolah setelah identitas Anda diverifikasi. Hubungi sekolah
            lewat kanal resmi. Tanpa akun, Anda tetap bisa{' '}
            <Link href="/pendaftaran/status">cek status pendaftaran</Link>{' '}
            dengan nomor registrasi dan nomor WhatsApp.
          </p>
        </div>
      </div>
    </main>
  )
}
