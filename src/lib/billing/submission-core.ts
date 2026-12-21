/* Pure helpers for the offline-payment confirmation flow
   (payment_submissions, migration 18). No next/* or supabase imports so the
   module stays unit-testable under plain `node --test` — same contract as
   lib/billing/core.ts and lib/staff/leave.ts. */

import {
  detectDocumentMime,
  extensionForMime,
} from '../registration-documents.ts'
import type { DocumentMimeType } from '../../types/registration-documents.ts'
import { SUBMISSION_STATUSES } from '../../types/payment-submissions.ts'
import type { PaymentSubmissionStatus } from '../../types/payment-submissions.ts'

/* Private bucket from migration 18 — service-role only, no storage
   policies, mirroring ppdb-documents. Object path convention:
   <invoice_id>/<submission_id>.<ext> */
export const PAYMENT_PROOFS_BUCKET = 'payment-proofs'
export const MAX_PROOF_SIZE_BYTES = 4 * 1024 * 1024 // 4 MiB, mirrors the bucket limit

/* Proof photos only — a PDF transfer receipt is deliberately rejected
   (the task's "bukti foto" surface; documents stay in ppdb-documents). */
export const PROOF_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export type ProofMimeType = (typeof PROOF_MIME_TYPES)[number]

export const SUBMISSION_NOTE_MAX = 500
export const SUBMISSION_STAFF_NOTE_MAX = 1000

export const SUBMISSION_STATUS_LABELS: Record<PaymentSubmissionStatus, string> = {
  PENDING: 'Menunggu Verifikasi',
  APPROVED: 'Disetujui',
  REJECTED: 'Ditolak',
}

export function isSubmissionStatus(value: string): value is PaymentSubmissionStatus {
  return (SUBMISSION_STATUSES as readonly string[]).includes(value)
}

/* Magic-byte sniffing reuses the document detector (client headers and file
   extensions are both attacker-controlled), then narrows to the image
   subset this bucket accepts. */
export function detectProofMime(bytes: Uint8Array): ProofMimeType | null {
  const mime = detectDocumentMime(bytes)
  return (PROOF_MIME_TYPES as readonly string[]).includes(mime ?? '')
    ? (mime as ProofMimeType)
    : null
}

export function extensionForProofMime(mime: ProofMimeType): string {
  return extensionForMime(mime as DocumentMimeType)
}

export function proofStoragePath(invoiceId: string, submissionId: string, mime: ProofMimeType): string {
  return `${invoiceId}/${submissionId}.${extensionForProofMime(mime)}`
}

/* Parent's optional free-text note — bounded like every other
   parent-supplied string before it reaches PostgREST. */
export function parseSubmissionNote(raw: string | null | undefined):
  | { ok: true; value: string | null }
  | { ok: false; error: string } {
  const note = (raw ?? '').trim()
  if (note.length > SUBMISSION_NOTE_MAX) {
    return { ok: false, error: `Catatan maksimal ${SUBMISSION_NOTE_MAX} karakter.` }
  }
  return { ok: true, value: note || null }
}

/* The verifier's note. Required on REJECTED — the parent must be told why;
   optional on APPROVED. */
export function parseStaffNote(
  raw: string | null | undefined,
  decision: 'APPROVED' | 'REJECTED'
): { ok: true; value: string | null } | { ok: false; error: string } {
  const note = (raw ?? '').trim()
  if (note.length > SUBMISSION_STAFF_NOTE_MAX) {
    return { ok: false, error: `Catatan staf maksimal ${SUBMISSION_STAFF_NOTE_MAX} karakter.` }
  }
  if (decision === 'REJECTED' && note.length === 0) {
    return { ok: false, error: 'Catatan wajib diisi saat menolak konfirmasi — orang tua perlu tahu alasannya.' }
  }
  return { ok: true, value: note || null }
}
