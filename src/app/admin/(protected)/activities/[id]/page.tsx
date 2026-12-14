import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { MessageCircle } from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { ActivityPost } from '@/types/activity'
import { requireAdmin } from '@/lib/admin/auth'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { getSite } from '@/lib/site-server'
import {
  buildActivityMessage,
  hasWaNumber,
  waChatHref,
} from '@/lib/whatsapp/notify'
import { childDisplayName } from '@/lib/registration-documents'
import {
  getActivityPost,
  isMissingActivityTable,
  listActivityTargetIds,
  listTargetableRegistrations,
} from '@/lib/admin/activities'
import { AdminDataError } from '@/lib/admin/data'
import { isUuid } from '@/lib/admin/access'
import {
  ACTIVITY_STATUS_LABELS,
  formatDate,
  formatDateTime,
} from '@/lib/admin/format'
import { BackLink, StatusChip } from '@/components/admin/ui'
import { ActivityForm, DeleteActivityButton } from '@/components/admin/ActivityForm'

export const metadata: Metadata = { title: 'Ubah Aktivitas — Panel Admin' }

type PostLoad =
  | { post: ActivityPost | null; schemaMissing: false }
  | { post: null; schemaMissing: true }

async function loadActivityPost(
  client: SupabaseClient,
  id: string
): Promise<PostLoad> {
  try {
    return { post: await getActivityPost(client, id), schemaMissing: false }
  } catch (e) {
    if (e instanceof AdminDataError && isMissingActivityTable(e)) {
      return { post: null, schemaMissing: true }
    }
    throw e
  }
}

export default async function ActivityDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await requireAdmin()
  const { id } = await params
  if (!isUuid(id)) notFound()

  const client = createServiceRoleClient()
  const { post, schemaMissing } = await loadActivityPost(client, id)
  if (schemaMissing) {
    return (
      <div className="adm-detail">
        <BackLink href="/admin/activities">Semua aktivitas</BackLink>
        <p className="mx-card adm-empty">
          Aktivitas harian belum tersedia — migrasi 10_daily_activities.sql
          belum diterapkan.
        </p>
      </div>
    )
  }
  if (!post) notFound()

  const [targets, selectedTargets] = await Promise.all([
    listTargetableRegistrations(client),
    listActivityTargetIds(client, post.id),
  ])

  /* Post-publish, one admin-initiated wa.me button per targeted registration —
     the admin opens each chat by hand; nothing is sent automatically. */
  const notifyTargets =
    post.status === 'PUBLISHED'
      ? targets.filter((t) => selectedTargets.includes(t.id))
      : []
  const site = notifyTargets.length > 0 ? await getSite() : null

  const meta: [string, React.ReactNode][] = [
    ['Tanggal Kegiatan', formatDate(post.activity_date)],
    ['Dibuat', formatDateTime(post.created_at)],
    ['Diperbarui', formatDateTime(post.updated_at)],
    [
      'Terbit',
      post.published_at ? formatDateTime(post.published_at) : '—',
    ],
  ]

  return (
    <div className="adm-detail">
      <BackLink href="/admin/activities">Semua aktivitas</BackLink>
      <div className="adm-detail__head">
        <h1>{post.title}</h1>
        <StatusChip
          status={post.status}
          label={ACTIVITY_STATUS_LABELS[post.status] ?? post.status}
        />
        <span className="adm-detail__actions">
          <DeleteActivityButton post={post} />
        </span>
      </div>

      <dl className="mx-card adm-fields adm-actmeta">
        {meta.map(([label, value]) => (
          <div key={label} className="adm-fields__row">
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      {site && notifyTargets.length > 0 && (
        <div className="mx-card adm-wanotify-card">
          <h2 className="adm-wanotify__title">Kabari Orang Tua</h2>
          <ul className="adm-wanotify__list">
            {notifyTargets.map((reg) => (
              <li key={reg.id} className="adm-wanotify__row">
                <span className="adm-wanotify__who">
                  {childDisplayName(reg.child_nickname, reg.child_full_name)}{' '}
                  <span className="adm-mono">{reg.registration_number}</span>
                </span>
                {hasWaNumber(reg.parent_phone) ? (
                  <a
                    className="adm-wa adm-wa--cta"
                    href={waChatHref(
                      reg.parent_phone,
                      buildActivityMessage({
                        siteName: site.name,
                        parentName: reg.parent_name,
                        childName: childDisplayName(reg.child_nickname, reg.child_full_name),
                        activityTitle: post.title,
                        dashboardUrl: `${site.url}/dasbor`,
                      })
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MessageCircle aria-hidden="true" />
                    <span>Kabari via WhatsApp</span>
                  </a>
                ) : (
                  <span className="adm-wanotify__nophone">Tanpa nomor WhatsApp</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mx-card adm-actform-wrap">
        <ActivityForm
          post={post}
          targets={targets}
          selectedTargets={selectedTargets}
        />
      </div>
    </div>
  )
}
