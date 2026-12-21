import type { Metadata } from 'next'
import { LoginForm } from '@/components/admin/LoginForm'
import { isSupabaseConfigured } from '@/lib/supabase/client'

export const metadata: Metadata = {
  title: 'Masuk — Panel Admin',
  robots: 'noindex, nofollow',
}

const NOTICES: Record<string, string> = {
  auth: 'Silakan masuk untuk mengakses Panel Admin.',
  forbidden: 'Akun Anda tidak memiliki akses ke Panel Admin.',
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
        <p className="adm-login__brand">Panel Admin</p>
        <h1>Masuk</h1>
        <p className="adm-login__hint">
          Area internal untuk memproses inquiry dan pendaftaran PPDB.
        </p>
        {notice && (
          <p className="adm-notice" role="alert">
            {notice}
          </p>
        )}
        {isSupabaseConfigured() ? (
          <LoginForm />
        ) : (
          <p className="adm-login__hint">
            Mode demo: portal masuk nonaktif — situs ini tidak terhubung ke
            database.
          </p>
        )}
      </div>
    </main>
  )
}
