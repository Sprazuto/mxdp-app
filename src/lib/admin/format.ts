/* Presentation helpers shared by admin pages — pure, unit-testable. */
import type { InquiryStatus, RegistrationStatus } from '@/types/admin'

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

export function queryString(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '' && v !== 0) sp.set(k, String(v))
  }
  const s = sp.toString()
  return s ? `?${s}` : ''
}
