import type { Metadata } from 'next'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireAdmin } from '@/lib/admin/auth'
import { createServiceRoleClient } from '@/lib/supabase/service'
import {
  isActivitySchemaAvailable,
  listTargetableRegistrations,
} from '@/lib/admin/activities'
import { BackLink } from '@/components/admin/ui'
import { ActivityForm } from '@/components/admin/ActivityForm'

export const metadata: Metadata = { title: 'Buat Aktivitas — Panel Admin' }

export default async function NewActivityPage() {
  await requireAdmin()
  const client = createServiceRoleClient()
  const available = await isActivitySchemaAvailable(client)

  return (
    <div className="adm-detail">
      <BackLink href="/admin/activities">Semua aktivitas</BackLink>
      <div className="adm-detail__head">
        <h1>Buat Aktivitas</h1>
      </div>
      {!available ? (
        <p className="mx-card adm-empty">
          Aktivitas harian belum tersedia — migrasi 10_daily_activities.sql
          belum diterapkan.
        </p>
      ) : (
        <NewActivityForm client={client} />
      )}
    </div>
  )
}

async function NewActivityForm({ client }: { client: SupabaseClient }) {
  const targets = await listTargetableRegistrations(client)
  if (targets.length === 0) {
    return (
      <p className="mx-card adm-empty">
        Belum ada pendaftaran PPDB untuk dijadikan sasaran. Buat kiriman
        setelah ada registrasi masuk.
      </p>
    )
  }
  return (
    <div className="mx-card adm-actform-wrap">
      <ActivityForm post={null} targets={targets} selectedTargets={[]} />
    </div>
  )
}
