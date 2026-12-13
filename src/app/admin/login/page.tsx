import type { Metadata } from 'next'
import { LoginForm } from '@/components/admin/LoginForm'

export const metadata: Metadata = {
  title: 'Masuk — MXDP Admin',
  robots: 'noindex, nofollow',
}

const NOTICES: Record<string, string> = {
  auth: 'Silakan masuk untuk mengakses MXDP Admin.',
  forbidden: 'Akun Anda tidak memiliki akses ke MXDP Admin.',
  config: 'Layanan belum dikonfigurasi. Hubungi pemilik situs.',
}

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const { error } = await searchParams
  const key = Array.isArray(error) ? error[0] : error
  const notice = key ? NOTICES[key] : undefined

  return (
    <main className="adm-login">
      <div className="mx-card adm-login__card">
        <p className="adm-login__brand">MXDP Admin</p>
        <h1>Masuk</h1>
        <p className="adm-login__hint">
          Area internal untuk memproses inquiry dan pendaftaran PPDB.
        </p>
        {notice && (
          <p className="adm-notice" role="alert">
            {notice}
          </p>
        )}
        <LoginForm />
      </div>
    </main>
  )
}
