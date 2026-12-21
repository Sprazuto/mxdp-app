import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { requireAdmin } from '@/lib/admin/auth'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { getInquiry } from '@/lib/admin/data'
import { getSite } from '@/lib/site-server'
import { buildInquiryFollowUpMessage } from '@/lib/whatsapp/notify'
import { updateInquiryStatusAction } from '@/lib/admin/actions'
import {
  formatDate,
  formatDateTime,
  INQUIRY_STATUS_LABELS,
} from '@/lib/admin/format'
import { BackLink, StatusChip, WaLink } from '@/components/admin/ui'
import { StatusForm } from '@/components/admin/StatusForm'
import { canEmailParent } from '@/lib/admin/notify'
import { INQUIRY_STATUSES, type InquiryStatus } from '@/types/admin'

export const metadata: Metadata = { title: 'Detail Inquiry — Panel Admin' }

export default async function InquiryDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await requireAdmin()
  const { id } = await params
  const inquiry = await getInquiry(createServiceRoleClient(), id)
  if (!inquiry) notFound()
  const site = await getSite()

  const fields: [string, React.ReactNode][] = [
    ['Masuk', formatDateTime(inquiry.created_at)],
    ['Nama Orang Tua', inquiry.parent_name],
    ['Nama Anak', inquiry.child_name ?? '—'],
    ['Usia Anak', inquiry.child_age ?? '—'],
    [
      'Telepon',
      <span key="p" className="adm-phone">
        {inquiry.phone_number}
        <WaLink
          phone={inquiry.phone_number}
          message={buildInquiryFollowUpMessage({
            siteName: site.fullName,
            parentName: inquiry.parent_name,
            childName: inquiry.child_name,
            childAge: inquiry.child_age,
          })}
        />
      </span>,
    ],
    ['Email', inquiry.email ?? '—'],
    ['Tanggal Kunjungan Pilihan', formatDate(inquiry.preferred_visit_date)],
    ['Catatan', inquiry.notes ?? '—'],
  ]

  return (
    <div className="adm-detail">
      <BackLink href="/admin/inquiries">Semua inquiries</BackLink>
      <div className="adm-detail__head">
        <h1>{inquiry.parent_name}</h1>
        <StatusChip
          status={inquiry.status}
          label={INQUIRY_STATUS_LABELS[inquiry.status as InquiryStatus] ?? inquiry.status}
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
            id={inquiry.id}
            current={inquiry.status}
            action={updateInquiryStatusAction}
            emailPossible={canEmailParent(process.env, inquiry.email)}
            options={INQUIRY_STATUSES.map((s) => ({ value: s, label: INQUIRY_STATUS_LABELS[s] }))}
          />
        </div>
      </div>
    </div>
  )
}
