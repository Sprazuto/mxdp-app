'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import {
  checkLoginRateLimit,
  getClientIpFromHeaders,
} from '@/lib/rate-limit'
import { isAdminEmail, isUuid } from '@/lib/admin/access'
import { isAttendanceDate } from '@/lib/admin/attendance'
import { ATTENDANCE_SESSIONS, ATTENDANCE_STATUSES } from '@/types/admin'
import { isLeaderRole } from './access'
import { parseDecisionNotes, parseLeaveInput } from './leave'
import { requireStaff } from './auth'
import {
  STAFF_LOGIN_PATH,
  sanitizeStaffNext,
  todayWibIso,
} from './access'
import { getSelfAttendance, listRombelStudents } from './data'

export interface StaffLoginState {
  error: string | null
}

export async function staffSignIn(
  _prev: StaffLoginState,
  formData: FormData
): Promise<StaffLoginState> {
  const email = String(formData.get('email') ?? '').trim()
  const password = String(formData.get('password') ?? '')
  const next = sanitizeStaffNext(String(formData.get('next') ?? ''))
  if (!email || !password) return { error: 'Email dan kata sandi wajib diisi.' }
  if (!isSupabaseConfigured()) return { error: 'Layanan belum dikonfigurasi.' }

  // Same app-level throttle as the admin login — a denied attempt never
  // reaches Supabase Auth.
  const throttle = await checkLoginRateLimit(
    `staf:${email}`,
    getClientIpFromHeaders(await headers())
  )
  if (throttle.degraded) {
    console.warn('[staf-login] distributed login limiter unavailable; decision is instance-local only')
  }
  if (!throttle.allowed) {
    return { error: 'Terlalu banyak percobaan masuk. Coba lagi dalam beberapa menit.' }
  }

  const supabase = await createSupabaseAuthClient()
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) return { error: 'Email atau kata sandi salah.' }

  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    await supabase.auth.signOut()
    return { error: 'Email atau kata sandi salah.' }
  }

  // Staff gate: an active staff row, or the ADMIN_EMAILS allowlist (the
  // admin-fallback role). A parent account that signs in here is signed
  // straight back out — it has no business in /staf.
  const { data: staffRow, error: staffError } = await supabase
    .from('staff')
    .select('id')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .maybeSingle()
  if (staffError) {
    await supabase.auth.signOut()
    console.error('[staf-login] staff lookup failed:', staffError.message)
    return { error: 'Portal staf belum tersedia. Hubungi admin.' }
  }
  if (!staffRow && !isAdminEmail(user.email)) {
    await supabase.auth.signOut()
    return { error: 'Akun ini tidak terdaftar sebagai staf.' }
  }
  redirect(next)
}

export async function staffSignOut(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseAuthClient()
    await supabase.auth.signOut()
  }
  redirect(STAFF_LOGIN_PATH)
}

export interface StaffActionState {
  ok: boolean
  error: string | null
  message: string | null
}

const idle: StaffActionState = { ok: false, error: null, message: null }

/* A self-service action requires a real staff row — the admin-fallback
   session (env allowlist, no row) can read but has no staff_id to write
   against. */
async function requireStaffWithRow() {
  const identity = await requireStaff()
  if (!identity.staff) {
    return { identity, error: 'Akun admin tanpa profil staf tidak bisa absen sendiri.' } as const
  }
  return { identity, error: null } as const
}

/* Check-in: one row per (staff_id, work_date). First check-in of the day
   inserts; a same-day sakit/izin row may be upgraded to HADIR on arrival,
   but a completed check-in is never silently overwritten. */
export async function staffCheckInAction(): Promise<StaffActionState> {
  const { identity, error } = await requireStaffWithRow()
  if (error) return { ...idle, error }
  const supabase = await createSupabaseAuthClient()
  const today = todayWibIso()
  const existing = await getSelfAttendance(supabase, identity.staff!.id, today)
  if (existing?.check_in_at) {
    return { ...idle, error: 'Anda sudah absen masuk hari ini.' }
  }
  const now = new Date().toISOString()
  if (existing) {
    const { error: e } = await supabase
      .from('staff_attendance')
      .update({ status: 'HADIR', check_in_at: now, updated_at: now })
      .eq('id', existing.id)
    if (e) return { ...idle, error: 'Gagal menyimpan absen masuk.' }
  } else {
    const { error: e } = await supabase.from('staff_attendance').insert({
      staff_id: identity.staff!.id,
      work_date: today,
      status: 'HADIR',
      check_in_at: now,
    })
    if (e) return { ...idle, error: 'Gagal menyimpan absen masuk.' }
  }
  revalidatePath('/staf')
  revalidatePath('/staf/absen')
  return { ok: true, error: null, message: 'Absen masuk tercatat. Selamat bertugas!' }
}

export async function staffCheckOutAction(): Promise<StaffActionState> {
  const { identity, error } = await requireStaffWithRow()
  if (error) return { ...idle, error }
  const supabase = await createSupabaseAuthClient()
  const today = todayWibIso()
  const existing = await getSelfAttendance(supabase, identity.staff!.id, today)
  if (!existing?.check_in_at) {
    return { ...idle, error: 'Belum ada absen masuk hari ini.' }
  }
  if (existing.check_out_at) {
    return { ...idle, error: 'Anda sudah absen pulang hari ini.' }
  }
  const now = new Date().toISOString()
  const { error: e } = await supabase
    .from('staff_attendance')
    .update({ check_out_at: now, updated_at: now })
    .eq('id', existing.id)
  if (e) return { ...idle, error: 'Gagal menyimpan absen pulang.' }
  revalidatePath('/staf')
  revalidatePath('/staf/absen')
  return { ok: true, error: null, message: 'Absen pulang tercatat. Hati-hati di jalan!' }
}

/* Izin / sakit for a date (defaults to today): upserts the day's row —
   status + note, without touching any recorded check-in times. */
export async function staffLeaveAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  const { identity, error } = await requireStaffWithRow()
  if (error) return { ...idle, error }
  const rawDate = String(formData.get('leaveDate') ?? '').trim() || todayWibIso()
  const status = String(formData.get('status') ?? '').trim()
  const notes = String(formData.get('notes') ?? '').trim()
  if (!isAttendanceDate(rawDate)) return { ...idle, error: 'Tanggal tidak valid.' }
  /* SAKIT/IZIN only — CUTI may exist on the enum (migration 14) but is
     written exclusively by an approved leave request, never self-filed. */
  if (status !== 'SAKIT' && status !== 'IZIN') {
    return { ...idle, error: 'Status harus Sakit atau Izin.' }
  }
  if (notes.length > 1000) return { ...idle, error: 'Catatan maksimal 1000 karakter.' }

  const supabase = await createSupabaseAuthClient()
  const existing = await getSelfAttendance(supabase, identity.staff!.id, rawDate)
  const now = new Date().toISOString()
  if (existing) {
    const { error: e } = await supabase
      .from('staff_attendance')
      .update({ status, notes: notes || null, updated_at: now })
      .eq('id', existing.id)
    if (e) return { ...idle, error: 'Gagal menyimpan catatan.' }
  } else {
    const { error: e } = await supabase.from('staff_attendance').insert({
      staff_id: identity.staff!.id,
      work_date: rawDate,
      status,
      notes: notes || null,
    })
    if (e) return { ...idle, error: 'Gagal menyimpan catatan.' }
  }
  revalidatePath('/staf')
  revalidatePath('/staf/absen')
  return { ok: true, error: null, message: `Catatan ${status === 'SAKIT' ? 'sakit' : 'izin'} tersimpan.` }
}

/* Guru class sheet: one submit writes every provided status for the
   rombel's own students on one date+session. Defense in depth — the
   student id set is re-fetched under RLS before writing, and the
   migration-13 policies reject any write outside her rombel even if the
   id set were forged. recorded_by/updated_by are always the caller. */
export async function classAttendanceAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  const identity = await requireStaff()
  if (identity.role !== 'GURU' || !identity.staff) {
    return { ...idle, error: 'Hanya guru yang mengabsen siswa.' }
  }
  const rombelId = String(formData.get('rombelId') ?? '').trim()
  const date = String(formData.get('attendanceDate') ?? '').trim()
  const session = String(formData.get('session') ?? '').trim()
  if (!isUuid(rombelId)) return { ...idle, error: 'Rombel tidak valid.' }
  if (!isAttendanceDate(date)) return { ...idle, error: 'Tanggal tidak valid.' }
  if (!ATTENDANCE_SESSIONS.includes(session as (typeof ATTENDANCE_SESSIONS)[number])) {
    return { ...idle, error: 'Sesi tidak dikenal.' }
  }

  const supabase = await createSupabaseAuthClient()
  let students
  try {
    students = await listRombelStudents(supabase, rombelId)
  } catch {
    return { ...idle, error: 'Rombel tidak bisa dimuat.' }
  }
  if (students.length === 0) {
    return { ...idle, error: 'Rombel ini bukan rombel Anda atau belum punya siswa.' }
  }
  const allowed = new Set(students.map((s) => s.id))

  const now = new Date().toISOString()
  let saved = 0
  let failed = 0
  for (const studentId of allowed) {
    const status = String(formData.get(`status_${studentId}`) ?? '').trim()
    if (!status) continue // untouched rows are skipped — no silent overwrite
    if (!ATTENDANCE_STATUSES.includes(status as (typeof ATTENDANCE_STATUSES)[number])) {
      failed += 1
      continue
    }
    const notes = String(formData.get(`notes_${studentId}`) ?? '').trim().slice(0, 1000) || null
    const { data: existing, error: lookupError } = await supabase
      .from('attendance_entries')
      .select('id')
      .eq('registration_id', studentId)
      .eq('attendance_date', date)
      .eq('session', session)
      .maybeSingle()
    if (lookupError) {
      failed += 1
      continue
    }
    if (existing) {
      const { error: e } = await supabase
        .from('attendance_entries')
        .update({ status, notes, updated_at: now, updated_by: identity.user.id })
        .eq('id', (existing as { id: string }).id)
        .eq('registration_id', studentId)
      if (e) failed += 1
      else saved += 1
    } else {
      const { error: e } = await supabase.from('attendance_entries').insert({
        registration_id: studentId,
        attendance_date: date,
        session,
        status,
        notes,
        updated_at: now,
        recorded_by: identity.user.id,
        updated_by: identity.user.id,
      })
      if (e) failed += 1
      else saved += 1
    }
  }

  revalidatePath(`/staf/kelas/${rombelId}`)
  revalidatePath('/staf/kelas')
  revalidatePath('/staf')
  if (saved === 0 && failed === 0) {
    return { ...idle, error: 'Tidak ada status yang diisi.' }
  }
  return {
    ok: failed === 0,
    error: failed > 0 ? `${failed} catatan gagal disimpan — periksa kembali.` : null,
    message: `${saved} catatan kehadiran tersimpan.`,
  }
}

/* ------------------------------------------------------------ cuti/izin */

/* File a CUTI/IZIN/Sakit request. The insert runs under the caller's own
   session: migration-14 RLS forces staff_id = her staff row and a clean
   PENDING state (status/decided_* are not even granted for INSERT). */
export async function submitLeaveRequestAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  const { identity, error } = await requireStaffWithRow()
  if (error) return { ...idle, error }
  const parsed = parseLeaveInput({
    kind: String(formData.get('kind') ?? ''),
    startDate: String(formData.get('startDate') ?? ''),
    endDate: String(formData.get('endDate') ?? ''),
    reason: String(formData.get('reason') ?? ''),
    attachmentUrl: String(formData.get('attachmentUrl') ?? ''),
  })
  if (!parsed.ok) return { ...idle, error: parsed.error }

  const supabase = await createSupabaseAuthClient()
  const { error: e } = await supabase.from('leave_requests').insert({
    staff_id: identity.staff!.id,
    ...parsed.value,
  })
  if (e) return { ...idle, error: 'Gagal mengirim pengajuan. Coba lagi.' }
  revalidatePath('/staf')
  revalidatePath('/staf/cuti')
  return { ok: true, error: null, message: 'Pengajuan terkirim — menunggu persetujuan kepala sekolah.' }
}

/* Withdraw a still-pending request. RLS scopes the delete to the caller's
   own PENDING rows, so a forged id simply affects nothing. */
export async function cancelLeaveRequestAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  const { identity, error } = await requireStaffWithRow()
  if (error) return { ...idle, error }
  const requestId = String(formData.get('requestId') ?? '').trim()
  if (!isUuid(requestId)) return { ...idle, error: 'Pengajuan tidak valid.' }

  const supabase = await createSupabaseAuthClient()
  const { error: e } = await supabase
    .from('leave_requests')
    .delete()
    .eq('id', requestId)
    .eq('staff_id', identity.staff!.id)
    .eq('status', 'PENDING')
  if (e) return { ...idle, error: 'Gagal membatalkan pengajuan.' }
  revalidatePath('/staf')
  revalidatePath('/staf/cuti')
  return { ok: true, error: null, message: 'Pengajuan dibatalkan.' }
}

/* Leader decision — approve/reject + note. The ONLY write path is the
   decide_leave_request() RPC (SECURITY DEFINER): it records the decision
   AND, on approval, marks the requester's staff_attendance for every
   weekday in the range — atomically, so the two can never drift. Requires
   a real staff row: decided_by points at staff.id, and an env-allowlist
   admin session (no staff row) is read-only here. */
export async function decideLeaveRequestAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  const identity = await requireStaff()
  if (!isLeaderRole(identity.role)) {
    return { ...idle, error: 'Hanya kepala sekolah atau admin yang memutuskan pengajuan.' }
  }
  if (!identity.staff) {
    return { ...idle, error: 'Akun admin tanpa profil staf tidak bisa memutuskan pengajuan.' }
  }
  const requestId = String(formData.get('requestId') ?? '').trim()
  const decision = String(formData.get('decision') ?? '').trim().toUpperCase()
  if (!isUuid(requestId)) return { ...idle, error: 'Pengajuan tidak valid.' }
  if (decision !== 'APPROVED' && decision !== 'REJECTED') {
    return { ...idle, error: 'Keputusan tidak dikenal.' }
  }
  const notes = parseDecisionNotes(String(formData.get('notes') ?? ''))
  if (!notes.ok) return { ...idle, error: notes.error }

  const supabase = await createSupabaseAuthClient()
  const { data, error: e } = await supabase.rpc('decide_leave_request', {
    p_request_id: requestId,
    p_status: decision,
    p_notes: notes.value,
  })
  if (e) {
    const msg = typeof e.message === 'string' ? e.message : ''
    if (msg.includes('sudah diputuskan') || msg.includes('tidak ditemukan')) {
      return { ...idle, error: 'Pengajuan ini sudah diputuskan atau tidak ditemukan.' }
    }
    return { ...idle, error: 'Gagal menyimpan keputusan. Coba lagi.' }
  }
  const marked = Number((data as { days_marked?: number } | null)?.days_marked ?? 0)
  revalidatePath('/staf')
  revalidatePath('/staf/cuti')
  revalidatePath('/staf/absen')
  revalidatePath('/staf/rekap')
  return {
    ok: true,
    error: null,
    message:
      decision === 'APPROVED'
        ? `Pengajuan disetujui — ${marked} hari kerja ditandai di absensi staf.`
        : 'Pengajuan ditolak.',
  }
}
