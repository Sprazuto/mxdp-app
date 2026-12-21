import type { Metadata } from 'next'
import { StaffLoginForm } from '@/components/staff/StaffLoginForm'
import { firstParam } from '@/lib/admin/access'
import { sanitizeStaffNext } from '@/lib/staff/access'
import { isSupabaseConfigured } from '@/lib/supabase/client'

export const metadata: Metadata = {
  title: 'Masuk — Portal Staf',
  robots: 'noindex, nofollow',
}

const NOTICES: Record<string, string> = {
  auth: 'Silakan masuk untuk mengakses Portal Staf.',
  forbidden: 'Akun ini tidak terdaftar sebagai staf.',
  config: 'Portal staf belum tersedia. Hubungi admin.',
}

export default async function StaffLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const sp = await searchParams
  const notice = NOTICES[firstParam(sp.error)]
  const next = sanitizeStaffNext(firstParam(sp.next))

  return (
    <main className="adm-login">
      <div className="mx-card adm-login__card">
        <p className="adm-login__brand">Portal Staf</p>
        <h1>Masuk</h1>
        <p className="adm-login__hint">
          Area internal guru dan kepala sekolah — absensi dan informasi kelas.
        </p>
        {notice && (
          <p className="adm-notice" role="alert">
            {notice}
          </p>
        )}
        {isSupabaseConfigured() ? (
          <StaffLoginForm next={next} />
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
