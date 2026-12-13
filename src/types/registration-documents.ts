/* Row shape mirrors supabase/migrations/05_registration_documents.sql
   column-for-column; keep in sync with the migration. */

import type { RegistrationStatus } from './admin.ts'

export const DOCUMENT_KINDS = [
  'akta_kelahiran',
  'kartu_keluarga',
  'foto_anak',
  'lainnya',
] as const
export type DocumentKind = (typeof DOCUMENT_KINDS)[number]

export const DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const
export type DocumentMimeType = (typeof DOCUMENT_MIME_TYPES)[number]

export interface RegistrationDocument {
  id: string
  registration_id: string
  kind: DocumentKind
  storage_path: string
  original_name: string
  mime_type: DocumentMimeType
  size_bytes: number
  created_at: string
}

/* Minimal, non-sensitive view returned by POST /api/ppdb/status after the
   caller proves both the registration number and the parent phone. No file
   links — documents are listed as metadata only. */
export interface RegistrationStatusDocument {
  kind: DocumentKind
  createdAt: string
}

export interface RegistrationStatusView {
  registrationNumber: string
  childName: string
  program: string
  status: RegistrationStatus
  createdAt: string
  documents: RegistrationStatusDocument[]
}
