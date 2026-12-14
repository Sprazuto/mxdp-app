/* Row shapes mirror supabase/migrations/01_inquiries.sql and
   02_ppdb_and_auth.sql column-for-column; keep in sync with the migrations. */

export const INQUIRY_STATUSES = ['NEW', 'CONTACTED', 'SCHEDULED', 'VISITED', 'CLOSED'] as const
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number]

export const REGISTRATION_STATUSES = ['PENDING', 'VERIFIED', 'ACCEPTED', 'REJECTED'] as const
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number]

export interface Inquiry {
  id: string
  created_at: string
  parent_name: string
  child_name: string | null
  child_age: string | null
  phone_number: string
  email: string | null
  preferred_visit_date: string | null
  notes: string | null
  status: string
}

export interface Registration {
  id: string
  created_at: string
  registration_number: string
  parent_name: string
  parent_phone: string
  parent_email: string | null
  child_full_name: string
  child_nickname: string | null
  child_dob: string
  gender: 'L' | 'P'
  program_applied: string
  status: RegistrationStatus
  notes: string | null
}

/* Mirrors supabase/migrations/05_registration_documents.sql; objects live in
   the private `ppdb-documents` bucket at `<registration_id>/<document_id>.<ext>`. */
export const REGISTRATION_DOCUMENT_KINDS = [
  'akta_kelahiran',
  'kartu_keluarga',
  'foto_anak',
  'lainnya',
] as const
export type RegistrationDocumentKind = (typeof REGISTRATION_DOCUMENT_KINDS)[number]

export interface RegistrationDocument {
  id: string
  registration_id: string
  kind: RegistrationDocumentKind
  storage_path: string
  original_name: string
  mime_type: string
  size_bytes: number
  created_at: string
}

/* Row shape mirrors supabase/migrations/09_attendance.sql column-for-column;
   keep in sync with the migration. One row per registration per date per
   session — UNIQUE (registration_id, attendance_date, session). */
export const ATTENDANCE_SESSIONS = ['PAGI', 'SIANG'] as const
export type AttendanceSession = (typeof ATTENDANCE_SESSIONS)[number]

export const ATTENDANCE_STATUSES = ['HADIR', 'SAKIT', 'IZIN', 'ALPA'] as const
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number]

export interface AttendanceEntry {
  id: string
  registration_id: string
  attendance_date: string
  session: AttendanceSession
  status: AttendanceStatus
  notes: string | null
  created_at: string
  updated_at: string
  recorded_by: string | null
  updated_by: string | null
}
