/* Row shapes mirror supabase/migrations/13_staff_roles_and_attendance.sql
   and 17_staff_announcements.sql column-for-column; keep in sync. */
import type { AttendanceStatus } from './admin'

export const STAFF_ROLES = ['ADMIN', 'KEPALA_SEKOLAH', 'GURU'] as const
export type StaffRole = (typeof STAFF_ROLES)[number]

/* The column set granted to `authenticated` — audit columns and seed_tag
   stay service-role only (migration 13 grants). */
export interface StaffMember {
  id: string
  user_id: string | null
  full_name: string
  role: StaffRole
  phone: string | null
  position: string | null
  is_active: boolean
}

export interface Rombel {
  id: string
  name: string
  program: string | null
  academic_year: string | null
  is_active: boolean
}

export interface RombelAssignment {
  rombel_id: string
  staff_id: string
  is_homeroom: boolean
}

export const STAFF_ATTENDANCE_STATUSES = ['HADIR', 'SAKIT', 'IZIN'] as const
export type StaffAttendanceStatus = (typeof STAFF_ATTENDANCE_STATUSES)[number]

export interface StaffAttendanceEntry {
  id: string
  staff_id: string
  work_date: string
  status: StaffAttendanceStatus
  check_in_at: string | null
  check_out_at: string | null
  notes: string | null
}

/* The registration column set the staff portal reads — the migration-07
   parent set plus the columns widened in migration 13 (rombel membership +
   the brief-profile fields). */
export interface StaffStudent {
  id: string
  created_at: string
  registration_number: string
  parent_name: string
  parent_phone: string
  child_full_name: string
  child_nickname: string | null
  child_dob: string
  gender: 'L' | 'P'
  program_applied: string
  status: string
  rombel_id: string | null
}

/* One student row on the guru attendance sheet: the registration row plus
   the existing entry for the chosen date+session (if recorded). */
export interface ClassAttendanceRow {
  student: StaffStudent
  entry: {
    id: string
    status: string
    notes: string | null
  } | null
}

/* staff_announcements row (migration 17) — the column set granted to
   `authenticated`; audit columns and seed_tag stay service-role only. */
export interface StaffAnnouncement {
  id: string
  author_staff_id: string | null
  title: string
  body: string
  pinned: boolean
  published_at: string
  expires_at: string | null
}

/* staff_announcements_feed() RPC result — live announcements plus the
   author's display name (the join only exists inside the SECURITY DEFINER
   function; guru cannot join staff rows herself). */
export interface StaffAnnouncementFeedItem {
  id: string
  title: string
  body: string
  pinned: boolean
  published_at: string
  expires_at: string | null
  author_name: string | null
}

/* Daily recap card on the leader dashboard — today's staff self-attendance
   vs the active directory, and today's student attendance vs the accepted
   roster. `belum` = active members with no row for today yet. */
export interface StaffDailyRecap {
  staffTotal: number
  staffByStatus: Record<StaffAttendanceStatus, number>
  staffUnrecorded: number
  studentTotal: number
  studentByStatus: Record<AttendanceStatus, number>
  studentUnrecorded: number
}

/* staff_ops_summary() RPC result — counts only, leaders only (migration 13). */
export interface StaffOpsSummary {
  students_accepted: number
  students_assigned_rombel: number
  registrations_pending: number
  registrations_verified: number
  inquiries_open: number
  inquiries_new: number
  invoices_sent: number
  invoices_paid: number
  invoices_outstanding_idr: number
  staff_active: number
  staff_present_today: number
}
