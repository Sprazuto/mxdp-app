/* Pure helpers shared by the PPDB status lookup, the document upload route
   and the status page UI. No Next.js or Supabase imports on purpose — the
   node:test unit tests (registration-documents.test.mjs) import this file
   directly, so every value import must be a relative path. */

import { DOCUMENT_KINDS } from '../types/registration-documents.ts'
import type { DocumentKind, DocumentMimeType } from '../types/registration-documents.ts'
import type { RegistrationStatus } from '../types/admin.ts'

export const DOCUMENTS_BUCKET = 'ppdb-documents'
export const MAX_DOCUMENT_SIZE_BYTES = 4 * 1024 * 1024 // 4 MiB, mirrors the column check + bucket limit
export const MAX_DOCUMENTS_PER_REGISTRATION = 6

/* Registration numbers look like REG-2026-XXXXXX (see generateRegistrationNumber
   in src/app/api/ppdb/route.ts). Loose bound only — no wildcard characters, so
   the value is safe for an equality query. */
export const REGISTRATION_NUMBER_PATTERN = /^[A-Z0-9-]{4,32}$/

export function normalizeRegistrationNumber(raw: string): string {
  return raw.trim().toUpperCase()
}

export function isValidRegistrationNumber(value: string): boolean {
  return REGISTRATION_NUMBER_PATTERN.test(value)
}

/* Digits only, then a leading 0 becomes the Indonesia country code 62:
   "0812 3456 7890" → "6281234567890"; "+62 812-3456-7890" → "6281234567890".
   Stored registrations keep whatever format the parent typed, so both sides
   must pass through this function before comparing. */
export function normalizeIndonesianPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  return digits.startsWith('0') ? `62${digits.slice(1)}` : digits
}

/* The public status view shows the nickname when parents gave one,
   otherwise just the first word of the full name — the status page is a
   confirmation surface, not a data dump. */
export function childDisplayName(nickname: string | null, fullName: string): string {
  const nick = nickname?.trim()
  if (nick) return nick
  return fullName.trim().split(/\s+/)[0] ?? fullName.trim()
}

/* Stored file.name is metadata only (it is never used to build a path — the
   storage key is <registration_id>/<document_id>.<ext>), but strip directory
   segments and control characters anyway and keep it bounded. */
export function sanitizeOriginalFilename(raw: string): string {
  const base = (raw.split(/[\\/]/).pop() ?? 'dokumen').replaceAll(/[\x00-\x1f\x7f]/g, '')
  const cleaned = base.trim()
  if (!cleaned) return 'dokumen'
  return cleaned.length > 160 ? cleaned.slice(0, 160) : cleaned
}

const ascii = (bytes: Uint8Array, from: number, to: number): string =>
  String.fromCharCode(...bytes.subarray(from, to))

/* Magic-byte sniffing — the client-supplied Content-Type header and the file
   extension are both attacker-controlled, so the route trusts only the bytes.
     PDF  : 25 50 44 46  ("%PDF")
     JPEG : FF D8 FF
     PNG  : 89 50 4E 47 0D 0A 1A 0A
     WebP : "RIFF" .... "WEBP"                                        */
export function detectDocumentMime(bytes: Uint8Array): DocumentMimeType | null {
  if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    return 'application/pdf'
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg'
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return 'image/png'
  }
  if (
    bytes.length >= 12 &&
    ascii(bytes, 0, 4) === 'RIFF' &&
    ascii(bytes, 8, 12) === 'WEBP'
  ) {
    return 'image/webp'
  }
  return null
}

export function extensionForMime(mime: DocumentMimeType): string {
  switch (mime) {
    case 'application/pdf':
      return 'pdf'
    case 'image/jpeg':
      return 'jpg'
    case 'image/png':
      return 'png'
    case 'image/webp':
      return 'webp'
  }
}

export function isDocumentKind(value: string): value is DocumentKind {
  return (DOCUMENT_KINDS as readonly string[]).includes(value)
}

export const DOCUMENT_KIND_LABELS: Record<DocumentKind, string> = {
  akta_kelahiran: 'Akta Kelahiran',
  kartu_keluarga: 'Kartu Keluarga',
  foto_anak: 'Foto Anak',
  lainnya: 'Dokumen Lainnya',
}

/* Parent-facing copy per registration status — statuses come from the CHECK
   constraint in 02_ppdb_and_auth.sql (mirrored in src/types/admin.ts). */
export const REGISTRATION_STATUS_COPY: Record<
  RegistrationStatus,
  { label: string; explanation: string }
> = {
  PENDING: {
    label: 'Menunggu Verifikasi',
    explanation:
      'Pendaftaran Anda sudah kami terima dan sedang menunggu verifikasi oleh tim admisi.',
  },
  VERIFIED: {
    label: 'Terverifikasi',
    explanation:
      'Data pendaftaran Anda telah diverifikasi. Tim admisi akan menghubungi Anda untuk langkah selanjutnya.',
  },
  ACCEPTED: {
    label: 'Diterima',
    explanation:
      'Selamat! Pendaftaran anak Anda telah diterima. Tim admisi akan menghubungi Anda untuk proses daftar ulang.',
  },
  REJECTED: {
    label: 'Tidak Diterima',
    explanation:
      'Mohon maaf, pendaftaran kali ini belum dapat kami terima. Silakan hubungi tim admisi untuk informasi lebih lanjut.',
  },
}

export function registrationStatusCopy(status: string): { label: string; explanation: string } {
  return (
    REGISTRATION_STATUS_COPY[status as RegistrationStatus] ?? {
      label: status,
      explanation: 'Status pendaftaran Anda sedang diperbarui oleh tim admisi.',
    }
  )
}
