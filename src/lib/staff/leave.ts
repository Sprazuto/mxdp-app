/* Pure helpers for leave/permission requests (/staf/cuti) — no next/* or
   supabase imports so the module stays unit-testable under plain
   `node --test`, mirroring lib/admin/attendance.ts. */
import { isAttendanceDate } from '../admin/attendance.ts'
import { LEAVE_KINDS, type LeaveKind } from '../../types/staff.ts'

export const LEAVE_KIND_LABELS: Record<LeaveKind, string> = {
  CUTI: 'Cuti',
  IZIN: 'Izin',
  SAKIT: 'Sakit',
}

export const LEAVE_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Menunggu',
  APPROVED: 'Disetujui',
  REJECTED: 'Ditolak',
}

/* Mirrors the migration-14 bounds so a bad form payload is rejected before
   PostgREST ever sees it. */
export const LEAVE_REASON_MAX = 2000
export const LEAVE_ATTACHMENT_MAX = 500
export const LEAVE_NOTES_MAX = 1000
export const LEAVE_MAX_SPAN_DAYS = 62

/* Weekday count (Mon–Fri, Asia/Jakarta semantics are irrelevant for pure
   date math) — decide_leave_request() marks exactly these days in
   staff_attendance, so the UI previews the same number. */
export function countLeaveWeekdays(startIso: string, endIso: string): number {
  if (!isAttendanceDate(startIso) || !isAttendanceDate(endIso)) return 0
  let count = 0
  const d = new Date(`${startIso}T00:00:00Z`)
  const end = new Date(`${endIso}T00:00:00Z`)
  while (d.getTime() <= end.getTime()) {
    const dow = d.getUTCDay()
    if (dow !== 0 && dow !== 6) count += 1
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return count
}

export function leaveRangeDays(startIso: string, endIso: string): number {
  if (!isAttendanceDate(startIso) || !isAttendanceDate(endIso)) return 0
  return (
    Math.round(
      (Date.parse(`${endIso}T00:00:00Z`) - Date.parse(`${startIso}T00:00:00Z`)) /
        86400e3
    ) + 1
  )
}

export interface LeaveInput {
  kind: string
  startDate: string
  endDate: string
  reason: string
  attachmentUrl: string
}

export interface ParsedLeave {
  kind: LeaveKind
  start_date: string
  end_date: string
  reason: string
  attachment_url: string | null
}

export type LeaveParse =
  | { ok: true; value: ParsedLeave }
  | { ok: false; error: string }

/* Validates + normalizes a pengajuan-cuti form payload — same shape as
   parseAttendanceInput: trims, empties → null, and never lets an invalid
   range reach the database (the CHECK would bounce it anyway, but as an
   opaque PostgREST error). */
export function parseLeaveInput(input: LeaveInput): LeaveParse {
  const kind = input.kind.trim().toUpperCase()
  if (!LEAVE_KINDS.includes(kind as LeaveKind)) {
    return { ok: false, error: 'Jenis pengajuan harus Cuti, Izin, atau Sakit.' }
  }
  const start = input.startDate.trim()
  const end = input.endDate.trim()
  if (!isAttendanceDate(start) || !isAttendanceDate(end)) {
    return { ok: false, error: 'Tanggal mulai/selesai tidak valid.' }
  }
  if (end < start) {
    return { ok: false, error: 'Tanggal selesai tidak boleh mendahului tanggal mulai.' }
  }
  if (leaveRangeDays(start, end) > LEAVE_MAX_SPAN_DAYS) {
    return { ok: false, error: `Rentang pengajuan maksimal ${LEAVE_MAX_SPAN_DAYS} hari.` }
  }
  const reason = input.reason.trim()
  if (reason.length === 0) {
    return { ok: false, error: 'Alasan wajib diisi.' }
  }
  if (reason.length > LEAVE_REASON_MAX) {
    return { ok: false, error: `Alasan maksimal ${LEAVE_REASON_MAX} karakter.` }
  }
  const attachment = input.attachmentUrl.trim()
  if (attachment.length > LEAVE_ATTACHMENT_MAX) {
    return { ok: false, error: `Tautan lampiran maksimal ${LEAVE_ATTACHMENT_MAX} karakter.` }
  }
  /* A pasted link must at least look like a URL or a storage path — never
     a javascript:/data: payload the approval queue would render as href. */
  if (attachment && !/^(https:\/\/|\/)[^\s<>"]+$/i.test(attachment)) {
    return { ok: false, error: 'Lampiran harus berupa tautan https:// atau path berkas.' }
  }
  return {
    ok: true,
    value: {
      kind: kind as LeaveKind,
      start_date: start,
      end_date: end,
      reason,
      attachment_url: attachment || null,
    },
  }
}

/* Same render contract for the decider's note field. */
export function parseDecisionNotes(raw: string): { ok: true; value: string | null } | { ok: false; error: string } {
  const notes = raw.trim()
  if (notes.length > LEAVE_NOTES_MAX) {
    return { ok: false, error: `Catatan maksimal ${LEAVE_NOTES_MAX} karakter.` }
  }
  return { ok: true, value: notes || null }
}

/* Safe href for the optional attachment — the queue only renders the link
   when it passed parseLeaveInput (https:// or /path), so a stored value
   that predates validation still never renders a javascript: href. */
export function safeAttachmentHref(url: string | null | undefined): string | null {
  if (!url) return null
  return /^(https:\/\/|\/)[^\s<>"]+$/i.test(url) ? url : null
}
