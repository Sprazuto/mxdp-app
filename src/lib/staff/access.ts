/* Pure helpers for the MXDP staff portal (/staf) — no next/* or supabase
   imports so the module stays unit-testable under plain `node --test`. */
import type { StaffRole } from '../../types/staff.ts'

export const STAFF_LOGIN_PATH = '/staf/login'
export const STAFF_HOME_PATH = '/staf'

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  ADMIN: 'Admin',
  KEPALA_SEKOLAH: 'Kepala Sekolah',
  GURU: 'Guru',
}

/* Roles that see the whole school (student list, recap, ops summary).
   Guru is deliberately absent — her world is her assigned rombel(s). */
export const STAFF_LEADER_ROLES: readonly StaffRole[] = ['ADMIN', 'KEPALA_SEKOLAH']

export function isLeaderRole(role: StaffRole): boolean {
  return STAFF_LEADER_ROLES.includes(role)
}

/* Post-login redirect targets must stay inside the staff portal — same
   open-redirect defense as the parent portal's sanitizeParentNext. */
const ALLOWED_NEXT_PREFIXES = [STAFF_HOME_PATH] as const

export function sanitizeStaffNext(raw: string | null | undefined): string {
  if (!raw) return STAFF_HOME_PATH
  const value = raw.trim()
  if (value.length === 0 || value.length > 200) return STAFF_HOME_PATH
  if (!/^\/[a-z0-9\-_~/]*$/i.test(value)) return STAFF_HOME_PATH
  if (!ALLOWED_NEXT_PREFIXES.some((p) => value === p || value.startsWith(`${p}/`))) {
    return STAFF_HOME_PATH
  }
  return value
}

/* Local-time YYYY-MM-DD for "hari ini" defaults — matches DatePicker's
   todayIso() (device-local), which is what teachers actually mean by
   "today" in WIB. */
export function todayLocalIso(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/* The school operates in WIB regardless of where the server runs —
   work_date for self check-in/out must be the Jakarta calendar date, not
   the host's UTC date (a 06:30 WIB check-in is still "today" at school). */
export function todayWibIso(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(now)
}

/* HH:MM display for check-in/out timestamps stored as timestamptz. */
export function formatTimeWib(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  })
}

export function formatIdr(amount: number): string {
  return `Rp ${amount.toLocaleString('id-ID')}`
}
