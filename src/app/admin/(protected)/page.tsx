import { NavLink as Link } from '@/components/nav-link'
import type { Metadata } from 'next'
import { ArrowRight, ClipboardList, FileText } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/auth'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { countByStatus } from '@/lib/admin/data'
import { StatusChip } from '@/components/admin/ui'
import {
  INQUIRY_STATUS_LABELS,
  REGISTRATION_STATUS_LABELS,
} from '@/lib/admin/format'
import type { InquiryStatus, RegistrationStatus } from '@/types/admin'

export const metadata: Metadata = { title: 'Ringkasan — Panel Admin' }

export default async function AdminDashboardPage() {
  await requireAdmin()
  const client = createServiceRoleClient()
  const [inquiries, registrations] = await Promise.all([
    countByStatus(client, 'inquiries'),
    countByStatus(client, 'registrations'),
  ])

  const labelFor = (table: 'inquiries' | 'registrations', status: string) =>
    table === 'inquiries'
      ? (INQUIRY_STATUS_LABELS[status as InquiryStatus] ?? status)
      : (REGISTRATION_STATUS_LABELS[status as RegistrationStatus] ?? status)

  const cards = [
    {
      key: 'inquiries' as const,
      title: 'Inquiries',
      hint: 'Permintaan kunjungan dari formulir kontak publik.',
      href: '/admin/inquiries',
      icon: <FileText aria-hidden="true" />,
      data: inquiries,
    },
    {
      key: 'registrations' as const,
      title: 'Pendaftaran PPDB',
      hint: 'Registrasi formulir PPDB yang menunggu verifikasi.',
      href: '/admin/registrations',
      icon: <ClipboardList aria-hidden="true" />,
      data: registrations,
    },
  ]

  return (
    <div className="adm-dash">
      <h1>Ringkasan</h1>
      <div className="adm-dash__grid">
        {cards.map((card) => (
          <section key={card.key} className="mx-card adm-dash__card" aria-labelledby={`adm-${card.key}`}>
            <div className="adm-dash__head">
              <span className="adm-dash__icon">{card.icon}</span>
              <div>
                <h2 id={`adm-${card.key}`}>{card.title}</h2>
                <p>{card.hint}</p>
              </div>
              <strong className="adm-dash__total">{card.data.total}</strong>
            </div>
            <ul className="adm-dash__statuses">
              {card.data.byStatus.map((s) => (
                <li key={s.status}>
                  <StatusChip status={s.status} label={labelFor(card.key, s.status)} />
                  <span>{s.count}</span>
                </li>
              ))}
              {card.data.byStatus.length === 0 && <li className="adm-empty">Belum ada data.</li>}
            </ul>
            <Link className="mx-link" href={card.href}>
              Buka daftar <ArrowRight aria-hidden="true" />
            </Link>
          </section>
        ))}
      </div>
    </div>
  )
}
