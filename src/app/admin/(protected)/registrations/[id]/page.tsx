import { NavLink as Link } from '@/components/nav-link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { requireAdmin } from '@/lib/admin/auth'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { getRegistration } from '@/lib/admin/data'
import { getSite } from '@/lib/site-server'
import { buildRegistrationFollowUpMessage } from '@/lib/whatsapp/notify'
import { listAttendance } from '@/lib/admin/attendance'
import { listRegistrationDocuments } from '@/lib/admin/documents'
import { listLinkedParents } from '@/lib/admin/parents'
import { updateRegistrationStatusAction } from '@/lib/admin/actions'
import { claimCodeAction } from '@/lib/admin/claim-code-actions'
import { getActiveClaimCode, toClaimCodeGrantView } from '@/lib/claim-codes'
import {
  formatBytes,
  formatDate,
  formatDateTime,
  REGISTRATION_DOCUMENT_KIND_LABELS,
  REGISTRATION_STATUS_LABELS,
} from '@/lib/admin/format'
import { canEmailParent } from '@/lib/admin/notify'
import { BackLink, StatusChip, WaLink } from '@/components/admin/ui'
import { AttendancePanel } from '@/components/admin/AttendancePanel'
import { ClaimCodePanel } from '@/components/admin/ClaimCodePanel'
import { DocumentList } from '@/components/admin/DocumentList'
import { ParentLinks } from '@/components/admin/ParentLinks'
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
  const client = createServiceRoleClient()
  const registration = await getRegistration(client, id)
  if (!registration) notFound()
  const documents = await listRegistrationDocuments(client, registration.id)
  // Degrades honestly pre-migration-07: the section shows an unavailable
  // note instead of taking the whole detail page down.
  const linkedParents = await listLinkedParents(client, registration.id).catch(
    (e) => {
      console.warn('[admin] linked parents unavailable (migration 07?):', e)
      return null
    }
  )
  // Same degrade pattern: pre-migration-09 the section shows an unavailable
  // note instead of taking the detail page down.
  const attendance = await listAttendance(client, registration.id).catch((e) => {
    console.warn('[admin] attendance unavailable (migration 09?):', e)
    return null
  })
  const site = await getSite()
  // Same degrade pattern again: pre-migration-19 the claim-code panel shows
  // an unavailable note (undefined) instead of taking the page down.
  const activeClaimCode = await getActiveClaimCode(client, registration.id)
    .then((code) =>
      code ? toClaimCodeGrantView(site.fullName, registration.parent_phone, code) : null
    )
    .catch((e) => {
      console.warn('[admin] claim code unavailable (migration 19?):', e)
      return undefined
    })
  const docViews = documents.map((d) => ({
    id: d.id,
    kindLabel: REGISTRATION_DOCUMENT_KIND_LABELS[d.kind] ?? d.kind,
    name: d.original_name,
    sizeLabel: formatBytes(d.size_bytes),
    dateLabel: formatDate(d.created_at),
  }))

  const fields: [string, React.ReactNode][] = [
    ['No. Registrasi', <span key="n" className="adm-mono">{registration.registration_number}</span>],
    ['Masuk', formatDateTime(registration.created_at)],
    ['Nama Orang Tua', registration.parent_name],
    [
      'Telepon',
      <span key="p" className="adm-phone">
        {registration.parent_phone}
        <WaLink
          phone={registration.parent_phone}
          message={buildRegistrationFollowUpMessage({
            siteName: site.fullName,
            parentName: registration.parent_name,
            childName: registration.child_full_name,
            registrationNumber: registration.registration_number,
          })}
        />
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
        <Link
          className="mx-btn mx-btn--ghost adm-invoice-edit"
          href={`/admin/billing/new?reg=${registration.id}`}
        >
          Buat Invoice
        </Link>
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
            emailPossible={canEmailParent(process.env, registration.parent_email)}
            options={REGISTRATION_STATUSES.map((s) => ({
              value: s,
              label: REGISTRATION_STATUS_LABELS[s],
            }))}
          />
        </div>
      </div>

      <AttendancePanel registrationId={registration.id} entries={attendance} />

      <ParentLinks registrationId={registration.id} links={linkedParents} />

      <ClaimCodePanel
        registrationId={registration.id}
        active={activeClaimCode}
        action={claimCodeAction}
      />

      <section className="mx-card adm-docs" aria-labelledby="adm-docs-title">
        <h2 id="adm-docs-title">Dokumen</h2>
        {docViews.length === 0 ? (
          <p className="adm-docs__empty">Belum ada dokumen yang diunggah.</p>
        ) : (
          <DocumentList documents={docViews} />
        )}
      </section>
    </div>
  )
}
