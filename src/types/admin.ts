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
