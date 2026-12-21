import { NavLink as Link } from '@/components/nav-link'
import { requireAdmin } from '@/lib/admin/auth'
import { signOut } from '@/lib/admin/actions'
import { SubmitButton } from '@/components/submit-button'

/* The requireAdmin gate reads cookies — without force-dynamic, next build
   prerenders every admin page and bakes the anonymous redirect into the
   static output (signed-in admins then loop with the proxy). */
export const dynamic = 'force-dynamic'

export default async function ProtectedAdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await requireAdmin()
  return (
    <div className="adm-shell">
      <header className="adm-top">
        <div className="adm-top__row">
          <Link href="/admin" className="adm-brand">
            Panel Admin
          </Link>
          <nav className="adm-nav" aria-label="Navigasi admin">
            <Link href="/admin">Ringkasan</Link>
            <Link href="/admin/inquiries">Inquiries</Link>
            <Link href="/admin/registrations">Pendaftaran PPDB</Link>
            <Link href="/admin/billing">Tagihan</Link>
            <Link href="/admin/activities">Aktivitas</Link>
            <Link href="/staf/galeri">Galeri</Link>
            <Link href="/staf">Portal Staf</Link>
          </nav>
          <div className="adm-top__side">
            <span className="adm-user" title={user.email ?? undefined}>
              {user.email}
            </span>
            <form action={signOut}>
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
