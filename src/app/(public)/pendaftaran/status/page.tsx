import type { Metadata } from 'next'
import { getSite } from '@/lib/site-server'
import { RegistrationStatusCheck } from '@/components/registration-status'

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite()
  return {
    title: 'Cek Status Pendaftaran PPDB',
    description: `Cek status pendaftaran PPDB ${site.name} dan unggah dokumen persyaratan — tanpa perlu membuat akun.`,
  }
}

export default async function StatusPendaftaranPage() {
  const site = await getSite()
  return (
    <main id="konten" className="status-check">
      <div className="sc-wrap">
        <div className="status-check__lead">
          <span className="sc-label">PPDB</span>
          <h1 className="sc-display sc-display--lg">Cek Status Pendaftaran</h1>
          <p className="sc-body">
            Masukkan nomor registrasi dan nomor WhatsApp yang Anda gunakan saat
            mendaftar untuk melihat status pendaftaran dan mengunggah dokumen
            persyaratan — tanpa perlu membuat akun.
          </p>
        </div>
        <RegistrationStatusCheck site={site} />
      </div>
    </main>
  )
}
