import { NavLink as Link } from '@/components/nav-link'
import { requireStaff } from '@/lib/staff/auth'
import { isLeaderRole, STAFF_ROLE_LABELS } from '@/lib/staff/access'
import { staffSignOut } from '@/lib/staff/actions'
import { SubmitButton } from '@/components/submit-button'

/* Same contract as the admin layout: requireStaff reads cookies, so
   force-dynamic keeps the anonymous redirect out of the prerendered HTML. */
export const dynamic = 'force-dynamic'

export default async function ProtectedStaffLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const identity = await requireStaff()
  const leader = isLeaderRole(identity.role)
  const displayName = identity.staff?.full_name ?? identity.user.email ?? 'Staf'

  return (
    <div className="adm-shell">
      <header className="adm-top">
        <div className="adm-top__row">
          <Link href="/staf" className="adm-brand">
            Portal Staf
          </Link>
          <nav className="adm-nav" aria-label="Navigasi staf">
            <Link href="/staf">Beranda</Link>
            <Link href="/staf/pengumuman">Pengumuman</Link>
            {identity.staff && <Link href="/staf/absen">Absen Saya</Link>}
            <Link href="/staf/cuti">Cuti &amp; Izin</Link>
            <Link href="/staf/jadwal">Jadwal</Link>
            {identity.role === 'GURU' && <Link href="/staf/kelas">Kelas Saya</Link>}
            {(identity.staff || leader) && <Link href="/staf/laporan">Laporan</Link>}
            {leader && <Link href="/staf/siswa">Siswa</Link>}
            {leader && <Link href="/staf/pembayaran">Pembayaran</Link>}
            {leader && <Link href="/staf/rekap">Rekap</Link>}
          </nav>
          <div className="adm-top__side">
            <span className="adm-user" title={identity.user.email ?? undefined}>
              {displayName} · {STAFF_ROLE_LABELS[identity.role]}
            </span>
            <form action={staffSignOut}>
              <SubmitButton pendingLabel="Keluar…" className="mx-btn mx-btn--ghost">
                Keluar
              </SubmitButton>
            </form>
          </div>
        </div>
      </header>
      <main className="adm-main">{children}</main>
    </div>
  )
}
