import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { requireAdmin } from '@/lib/admin/auth'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { getRegistration } from '@/lib/admin/data'
import { updateRegistrationStatusAction } from '@/lib/admin/actions'
import {
  formatDate,
  formatDateTime,
  REGISTRATION_STATUS_LABELS,
} from '@/lib/admin/format'
import { BackLink, StatusChip, WaLink } from '@/components/admin/ui'
import { StatusForm } from '@/components/admin/StatusForm'
import { REGISTRATION_STATUSES } from '@/types/admin'

export const metadata: Metadata = { title: 'Detail Registrasi — Panel Admin' }

export default async function RegistrationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await requireAdmin()
  const { id } = await params
  const registration = await getRegistration(createServiceRoleClient(), id)
  if (!registration) notFound()

  const fields: [string, React.ReactNode][] = [
    ['No. Registrasi', <span key="n" className="adm-mono">{registration.registration_number}</span>],
    ['Masuk', formatDateTime(registration.created_at)],
    ['Nama Orang Tua', registration.parent_name],
    [
      'Telepon',
      <span key="p" className="adm-phone">
        {registration.parent_phone}
        <WaLink phone={registration.parent_phone} />
      </span>,
    ],
    ['Email', registration.parent_email ?? '—'],
    ['Nama Lengkap Anak', registration.child_full_name],
    ['Nama Panggilan', registration.child_nickname ?? '—'],
    ['Tanggal Lahir', formatDate(registration.child_dob)],
    ['Jenis Kelamin', registration.gender === 'L' ? 'Laki-laki' : 'Perempuan'],
    ['Program', registration.program_applied],
    ['Catatan', registration.notes ?? '—'],
  ]

  return (
    <div className="adm-detail">
      <BackLink href="/admin/registrations">Semua registrasi</BackLink>
      <div className="adm-detail__head">
        <h1 className="adm-mono">{registration.registration_number}</h1>
        <StatusChip
          status={registration.status}
          label={REGISTRATION_STATUS_LABELS[registration.status] ?? registration.status}
        />
      </div>

      <div className="adm-detail__grid">
        <dl className="mx-card adm-fields">
          {fields.map(([label, value]) => (
            <div key={label} className="adm-fields__row">
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div className="mx-card adm-detail__side">
          <StatusForm
            id={registration.id}
            current={registration.status}
            action={updateRegistrationStatusAction}
            options={REGISTRATION_STATUSES.map((s) => ({
              value: s,
              label: REGISTRATION_STATUS_LABELS[s],
            }))}
          />
        </div>
      </div>
    </div>
  )
}
