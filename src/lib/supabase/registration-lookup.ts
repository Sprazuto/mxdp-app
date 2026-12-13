import type { SupabaseClient } from '@supabase/supabase-js'
import type { Registration } from '@/types/admin'
import {
  isValidRegistrationNumber,
  normalizeIndonesianPhone,
  normalizeRegistrationNumber,
} from '../registration-documents.ts'

/* Columns needed by the parent-facing status view + document upload checks.
   Deliberately excludes parent_email and notes — the status endpoint is a
   minimal, non-sensitive surface. */
const LOOKUP_COLUMNS =
  'id, registration_number, parent_phone, child_full_name, child_nickname, program_applied, status, created_at'

/**
 * Credential check shared by POST /api/ppdb/status and /api/ppdb/documents:
 * registration number AND parent WhatsApp number must both match before any
 * data is revealed or written. Returns null for every failure mode —
 * not-found, bad format, phone mismatch and DB errors are indistinguishable
 * to the caller, so the endpoint cannot be used to enumerate registrations.
 */
export async function findRegistrationByCredentials(
  supabase: SupabaseClient,
  registrationNumberRaw: string,
  phoneRaw: string
): Promise<Registration | null> {
  const regNo = normalizeRegistrationNumber(registrationNumberRaw)
  if (!isValidRegistrationNumber(regNo)) return null

  const { data, error } = await supabase
    .from('registrations')
    .select(LOOKUP_COLUMNS)
    .eq('registration_number', regNo)
    .maybeSingle()

  if (error || !data) return null

  const stored = data as Registration
  if (normalizeIndonesianPhone(stored.parent_phone) !== normalizeIndonesianPhone(phoneRaw)) {
    return null
  }
  return stored
}
