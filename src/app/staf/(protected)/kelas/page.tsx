import { NavLink as Link } from '@/components/nav-link'
import type { Metadata } from 'next'
import { ArrowRight, Users } from 'lucide-react'
import { requireStaffRole } from '@/lib/staff/auth'
import {
  countStudentsByRombel,
  listMyRombels,
  staffDataClient,
} from '@/lib/staff/data'

export const metadata: Metadata = { title: 'Kelas Saya — Portal Staf' }

export default async function StaffKelasPage() {
  const identity = await requireStaffRole(['GURU'])
  const client = await staffDataClient(identity)
  const [rombels, counts] = await Promise.all([
    listMyRombels(client, identity.staff!.id),
    countStudentsByRombel(client),
  ])

  return (
    <div className="adm-list">
      <div className="adm-list__head">
        <h1>Kelas Saya</h1>
        <p>{rombels.length} rombel</p>
      </div>
      {rombels.length === 0 ? (
        <p className="mx-card adm-empty">
          Anda belum ditugaskan ke rombel mana pun — hubungi kepala sekolah
          atau admin.
        </p>
      ) : (
        <div className="stf-rombel-grid">
          {rombels.map((rombel) => (
            <section key={rombel.id} className="mx-card adm-dash__card">
              <div className="adm-dash__head">
                <span className="adm-dash__icon">
                  <Users aria-hidden="true" />
                </span>
                <div>
                  <h2>{rombel.name}</h2>
                  <p>
                    {counts.get(rombel.id) ?? 0} siswa
                    {rombel.program ? ` · ${rombel.program}` : ''}
                    {rombel.academic_year ? ` · ${rombel.academic_year}` : ''}
                  </p>
                </div>
              </div>
              <Link className="mx-link" href={`/staf/kelas/${rombel.id}`}>
                Buka absensi kelas <ArrowRight aria-hidden="true" />
              </Link>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
