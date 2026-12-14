/* Presentation helpers shared by admin pages — pure, unit-testable. */
import type {
  AttendanceSession,
  AttendanceStatus,
  InquiryStatus,
  RegistrationDocumentKind,
  RegistrationStatus,
} from '@/types/admin'
import type { ActivityStatus } from '@/types/activity'

export const INQUIRY_STATUS_LABELS: Record<InquiryStatus, string> = {
  NEW: 'Baru',
  CONTACTED: 'Dihubungi',
  SCHEDULED: 'Terjadwal',
  VISITED: 'Sudah Berkunjung',
  CLOSED: 'Selesai',
}

export const REGISTRATION_STATUS_LABELS: Record<RegistrationStatus, string> = {
  PENDING: 'Menunggu',
  VERIFIED: 'Terverifikasi',
  ACCEPTED: 'Diterima',
  REJECTED: 'Ditolak',
}

export const ACTIVITY_STATUS_LABELS: Record<ActivityStatus, string> = {
  DRAFT: 'Draf',
  PUBLISHED: 'Terbit',
}

export const REGISTRATION_DOCUMENT_KIND_LABELS: Record<RegistrationDocumentKind, string> = {
  akta_kelahiran: 'Akta Kelahiran',
  kartu_keluarga: 'Kartu Keluarga',
  foto_anak: 'Foto Anak',
  lainnya: 'Lainnya',
}

const DATE_FORMAT: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('id-ID', DATE_FORMAT)
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('id-ID', { ...DATE_FORMAT, hour: '2-digit', minute: '2-digit' })
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '—'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  const rounded = value.toLocaleString('id-ID', { maximumFractionDigits: unit === 0 ? 0 : 1 })
  return `${rounded} ${units[unit]}`
}

export function queryString(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '' && v !== 0) sp.set(k, String(v))
  }
  const s = sp.toString()
  return s ? `?${s}` : ''
}

export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  HADIR: 'Hadir',
  SAKIT: 'Sakit',
  IZIN: 'Izin',
  ALPA: 'Alpa',
}

export const ATTENDANCE_SESSION_LABELS: Record<AttendanceSession, string> = {
  PAGI: 'Pagi',
  SIANG: 'Siang',
}
