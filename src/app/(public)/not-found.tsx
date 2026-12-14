import { NavLink as Link } from '@/components/nav-link'
import { Butterfly } from '@/components/illustrations'

export default function NotFound() {
  return (
    <main className="status-page">
      <Butterfly style={{ width: '5rem' }} />
      <h1 className="sc-display">Halaman ini sedang bermain petak umpet.</h1>
      <p>
        Alamat yang Anda tuju tidak ditemukan. Mari kembali ke halaman utama.
      </p>
      <Link href="/" className="mx-btn mx-btn--primary">
        Kembali ke Beranda
      </Link>
    </main>
  )
}
