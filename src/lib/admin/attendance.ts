import type { SupabaseClient } from '@supabase/supabase-js'
import {
  ATTENDANCE_SESSIONS,
  ATTENDANCE_STATUSES,
  type AttendanceEntry,
  type AttendanceSession,
  type AttendanceStatus,
} from '../../types/admin.ts'
import { AdminDataError } from './data.ts'

/* Attendance data layer for the MXDP Admin area — injected client like
   data.ts so it stays unit-testable with a stub or the fake PostgREST
   server. Rows live on public.attendance_entries (migration 09): admins
   write through the service role; parents only ever SELECT the narrowed
   column set through RLS — never through this module. */

type QueryClient = Pick<SupabaseClient, 'from'>

/* How many recent rows the registration detail panel renders. One entry per
   session per day means this covers ~4 school months at 2 sessions/day. */
export const ATTENDANCE_LIST_LIMIT = 40

/* Bound on the free-text remark — mirrored by a CHECK constraint in the
   migration so even a direct PostgREST write cannot blow past it. */
export const ATTENDANCE_NOTES_MAX = 1000

/* `YYYY-MM-DD` AND a real calendar date inside a sane range — a typo'd or
   out-of-range value must never reach PostgREST as a raw "invalid input"
   error, and 32 Februari must not silently roll into March. */
export function isAttendanceDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!m) return false
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  if (y < 2000 || y > 2100) return false
  const dt = new Date(Date.UTC(y, mo - 1, d))
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === mo - 1 &&
    dt.getUTCDate() === d
  )
}

export interface AttendanceInput {
  date: string
  session: string
  status: string
  notes: string
}

export interface ParsedAttendance {
  attendance_date: string
  session: AttendanceSession
  status: AttendanceStatus
  notes: string | null
}

export type AttendanceParse =
  | { ok: true; value: ParsedAttendance }
  | { ok: false; error: string }

/* Validates + normalizes raw form input before any PostgREST call. Notes
   trim to null so the column stays NULL, not ''. */
export function parseAttendanceInput(input: AttendanceInput): AttendanceParse {
  const date = input.date.trim()
  if (!isAttendanceDate(date)) {
    return { ok: false, error: 'Tanggal kehadiran tidak valid.' }
  }
  if (!ATTENDANCE_SESSIONS.includes(input.session as AttendanceSession)) {
    return { ok: false, error: 'Sesi tidak dikenal.' }
  }
  if (!ATTENDANCE_STATUSES.includes(input.status as AttendanceStatus)) {
    return { ok: false, error: 'Status kehadiran tidak dikenal.' }
  }
  const notes = input.notes.trim()
  if (notes.length > ATTENDANCE_NOTES_MAX) {
    return {
      ok: false,
      error: `Catatan maksimal ${ATTENDANCE_NOTES_MAX} karakter.`,
    }
  }
  return {
    ok: true,
    value: {
      attendance_date: date,
      session: input.session as AttendanceSession,
      status: input.status as AttendanceStatus,
      notes: notes || null,
    },
  }
}

export async function listAttendance(
  client: QueryClient,
  registrationId: string,
  limit = ATTENDANCE_LIST_LIMIT
): Promise<AttendanceEntry[]> {
  const { data, error } = await client
    .from('attendance_entries')
    .select('*')
    .eq('registration_id', registrationId)
    .order('attendance_date', { ascending: false })
    .order('session', { ascending: true })
    .limit(limit)
  if (error) throw new AdminDataError(error.message)
  return (data ?? []) as AttendanceEntry[]
}

/* One row per (registration, date, session): read-then-write so the audit
   columns stay honest — recorded_by is the first writer, updated_by the
   last. A concurrent second writer on the same key collides on the UNIQUE
   constraint and surfaces as an error, never a silent overwrite. */
export async function saveAttendance(
  client: QueryClient,
  registrationId: string,
  value: ParsedAttendance,
  adminId: string
): Promise<void> {
  const { data: existing, error: lookupError } = await client
    .from('attendance_entries')
    .select('id')
    .eq('registration_id', registrationId)
    .eq('attendance_date', value.attendance_date)
    .eq('session', value.session)
    .maybeSingle()
  if (lookupError) throw new AdminDataError(lookupError.message)

  const now = new Date().toISOString()
  if (existing) {
    const { error } = await client
      .from('attendance_entries')
      .update({
        status: value.status,
        notes: value.notes,
        updated_at: now,
        updated_by: adminId,
      })
      .eq('id', (existing as { id: string }).id)
      .eq('registration_id', registrationId)
    if (error) throw new AdminDataError(error.message)
    return
  }

  const { error } = await client.from('attendance_entries').insert({
    registration_id: registrationId,
    ...value,
    updated_at: now,
    recorded_by: adminId,
    updated_by: adminId,
  })
  if (error) throw new AdminDataError(error.message)
}

/* Delete is scoped by BOTH the entry id and its registration so a crafted
   id can never remove another child's row. */
export async function deleteAttendance(
  client: QueryClient,
  registrationId: string,
  entryId: string
): Promise<void> {
  const { error } = await client
    .from('attendance_entries')
    .delete()
    .eq('id', entryId)
    .eq('registration_id', registrationId)
  if (error) throw new AdminDataError(error.message)
}
