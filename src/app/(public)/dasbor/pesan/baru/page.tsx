import type { Metadata } from 'next'
import { NavLink as Link } from '@/components/nav-link'
import { ArrowLeft } from 'lucide-react'
import { getSite } from '@/lib/site-server'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { requireParent } from '@/lib/parent/auth'
import { listParentRecipients, MessagingDataError } from '@/lib/messaging/data'
import { NewThreadForm } from '@/components/messaging/NewThreadForm'
import type { MessageRecipient } from '@/types/message'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite()
  return {
    title: 'Pesan Baru — Dasbor Orang Tua',
    description: `Mulai percakapan dengan guru atau admin ${site.name}.`,
    robots: 'noindex, nofollow',
  }
}

export default async function PesanBaruPage() {
  await requireParent()
  const supabase = await createSupabaseAuthClient()

  let recipients: MessageRecipient[] | null = null
  try {
    recipients = await listParentRecipients(supabase)
  } catch (e) {
    if (!(e instanceof MessagingDataError)) throw e
    console.error('[pesan/baru] recipients load failed:', e.message)
  }

  return (
    <main id="konten" className="status-check">
      <div className="sc-wrap">
        <div className="status-check__lead dasbor-lead">
          <div>
            <span className="sc-label">Dasbor Orang Tua</span>
            <h1 className="sc-display sc-display--lg">Pesan Baru</h1>
            <p className="sc-body">
              Kirim pesan kepada guru kelas anak Anda atau admin sekolah.
            </p>
          </div>
          <div className="dasbor-lead__side">
            <Link href="/dasbor/pesan" className="mx-btn mx-btn--ghost">
              <ArrowLeft aria-hidden="true" /> Semua pesan
            </Link>
          </div>
        </div>

        <div className="form-card msg-compose-card">
          {recipients === null ? (
            <p className="form-state__icon" role="alert">
              Tujuan pesan belum bisa dimuat — muat ulang halaman ini.
            </p>
          ) : recipients.length === 0 ? (
            <p role="status">
              Belum ada tujuan yang tersedia — akun Anda belum tertaut ke
              pendaftaran anak. Hubungi sekolah untuk menautkan akun.
            </p>
          ) : (
            <NewThreadForm recipients={recipients} />
          )}
        </div>
      </div>
    </main>
  )
}
