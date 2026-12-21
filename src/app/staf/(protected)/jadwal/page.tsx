import type { Metadata } from 'next'
import './jadwal.css'
import { requireStaff } from '@/lib/staff/auth'
import { isLeaderRole } from '@/lib/staff/access'
import { firstParam } from '@/lib/admin/access'
import {
  listAllRombels,
  listMyRombels,
  listStaffDirectory,
  staffDataClient,
  StaffDataError,
} from '@/lib/staff/data'
import { listSchedules } from '@/lib/staff/schedule-data'
import { ScheduleBoard } from '@/components/staff/ScheduleBoard'
import type { ScheduleGridEntry } from '@/types/teaching-schedule'

export const metadata: Metadata = { title: 'Jadwal Mengajar — Portal Staf' }

export default async function StaffJadwalPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const identity = await requireStaff()
  const leader = isLeaderRole(identity.role)
  const client = await staffDataClient(identity)
  const sp = await searchParams

  /* ------------------------------------------------ leader: scoped CRUD */
  if (leader) {
    let rombels: { id: string; name: string }[] = []
    let teachers: { id: string; name: string }[] = []
    let entries: ScheduleGridEntry[] = []
    let scopeId: string | null = null
    let failed = false
    const mode = firstParam(sp.mode) === 'guru' ? 'guru' : 'rombel'
    try {
      const [rombelRows, directory] = await Promise.all([
        listAllRombels(client),
        listStaffDirectory(client),
      ])
      rombels = rombelRows.map((r) => ({ id: r.id, name: r.name }))
      teachers = directory
        .filter((s) => s.role === 'GURU' && s.is_active)
        .map((s) => ({ id: s.id, name: s.full_name }))
      const options = mode === 'rombel' ? rombels : teachers
      const requested = firstParam(sp.id)
      scopeId = options.find((o) => o.id === requested)?.id ?? options[0]?.id ?? null
      if (scopeId) {
        entries = await listSchedules(
          client,
          mode === 'rombel' ? { rombelId: scopeId } : { staffId: scopeId }
        )
      }
    } catch (e) {
      if (!(e instanceof StaffDataError)) throw e
      failed = true
    }

    return (
      <div className="adm-list">
        <div className="adm-list__head">
          <h1>Jadwal Mengajar</h1>
          <p>Senin–Jumat · kelola jadwal semua guru per rombel.</p>
        </div>
        {failed ? (
          <p className="mx-card adm-empty" role="alert">
            Jadwal mengajar belum bisa dimuat — skema mungkin belum
            diterapkan sepenuhnya.
          </p>
        ) : (
          <ScheduleBoard
            canManage
            mode={mode}
            scopeId={scopeId}
            rombels={rombels}
            teachers={teachers}
            entries={entries}
          />
        )}
      </div>
    )
  }

  /* --------------------------------------------------- guru: read-only */
  let ownEntries: ScheduleGridEntry[] = []
  let rombelSections: { id: string; name: string; entries: ScheduleGridEntry[] }[] = []
  let failed = false
  if (identity.staff) {
    try {
      const [visible, myRombels] = await Promise.all([
        /* Under RLS a guru resolves only rows where she teaches or that
           belong to her rombels — the list needs no app-side filter. */
        listSchedules(client),
        listMyRombels(client, identity.staff.id),
      ])
      const staffId = identity.staff.id
      ownEntries = visible.filter((e) => e.staff_id === staffId)
      rombelSections = myRombels.map((rombel) => ({
        id: rombel.id,
        name: rombel.name,
        entries: visible.filter((e) => e.rombel_id === rombel.id),
      }))
    } catch (e) {
      if (!(e instanceof StaffDataError)) throw e
      failed = true
    }
  }

  return (
    <div className="adm-list">
      <div className="adm-list__head">
        <h1>Jadwal Mengajar Saya</h1>
        <p>Senin–Jumat · jadwal Anda dan rombel yang Anda ampu.</p>
      </div>
      {failed ? (
        <p className="mx-card adm-empty" role="alert">
          Jadwal mengajar belum bisa dimuat — skema mungkin belum diterapkan
          sepenuhnya.
        </p>
      ) : (
        <>
          <h2 className="stf-section">Pekan saya</h2>
          <ScheduleBoard
            canManage={false}
            mode="guru"
            scopeId={identity.staff?.id ?? null}
            rombels={[]}
            teachers={[]}
            entries={ownEntries}
          />
          {rombelSections.map((section) => (
            <section key={section.id}>
              <h2 className="stf-section">{section.name}</h2>
              <ScheduleBoard
                canManage={false}
                mode="rombel"
                scopeId={section.id}
                rombels={[]}
                teachers={[]}
                entries={section.entries}
              />
            </section>
          ))}
        </>
      )}
    </div>
  )
}
