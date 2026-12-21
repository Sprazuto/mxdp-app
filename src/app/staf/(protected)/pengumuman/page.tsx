import type { Metadata } from 'next'
import { requireStaff } from '@/lib/staff/auth'
import { isLeaderRole } from '@/lib/staff/access'
import {
  listAllAnnouncements,
  listVisibleAnnouncements,
  StaffDataError,
  staffDataClient,
} from '@/lib/staff/data'
import { AnnouncementBoard } from '@/components/staff/AnnouncementBoard'
import { AnnouncementManager } from '@/components/staff/AnnouncementManager'

export const metadata: Metadata = { title: 'Pengumuman — Portal Staf' }

export default async function StaffAnnouncementsPage() {
  const identity = await requireStaff()
  const leader = isLeaderRole(identity.role)
  const client = await staffDataClient(identity)

  /* Migration 17 might not be applied yet — degrade to an honest empty
     state instead of crashing the board. */
  const safe = async <T,>(p: Promise<T>, fallback: T): Promise<T> => {
    try {
      return await p
    } catch (e) {
      if (!(e instanceof StaffDataError)) throw e
      return fallback
    }
  }

  const items = await safe(listVisibleAnnouncements(client, leader), [])
  const managed = leader ? await safe(listAllAnnouncements(client), []) : null

  return (
    <div className="adm-list">
      <div className="adm-list__head">
        <h1>Pengumuman</h1>
        <p>Informasi resmi untuk seluruh staf — yang disematkan tampil di atas.</p>
      </div>

      {managed && <AnnouncementManager items={managed} />}

      <section className="mx-card adm-docs" aria-labelledby="stf-ann-board">
        <h2 id="stf-ann-board">Papan pengumuman</h2>
        <AnnouncementBoard items={items} />
      </section>
    </div>
  )
}
