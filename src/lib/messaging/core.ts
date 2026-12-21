/* Pure helpers for parent ↔ staff messaging (migration 22) — no next/* or
   supabase imports so the module stays unit-testable under `node --test`,
   same contract as lib/staff/access.ts. */

/* Mirrors the CHECK constraints on message_threads.subject and
   messages.body — keep in sync with the migration. */
export const MESSAGE_SUBJECT_MAX = 200
export const MESSAGE_BODY_MAX = 5000

export function validateThreadSubject(subject: string): string | null {
  if (subject.length === 0) return 'Perihal pesan wajib diisi.'
  if (subject.length > MESSAGE_SUBJECT_MAX) {
    return `Perihal maksimal ${MESSAGE_SUBJECT_MAX} karakter.`
  }
  return null
}

export function validateMessageBody(body: string): string | null {
  if (body.length === 0) return 'Isi pesan wajib diisi.'
  if (body.length > MESSAGE_BODY_MAX) {
    return `Isi pesan maksimal ${MESSAGE_BODY_MAX} karakter.`
  }
  return null
}

/* One-line preview for inbox rows — collapses all whitespace (newlines
   included) and ellipsizes past `max`. */
export function messagePreview(body: string, max = 90): string {
  const flat = body.replace(/\s+/g, ' ').trim()
  if (flat.length <= max) return flat
  return `${flat.slice(0, max - 1).trimEnd()}…`
}

/* Unread badge total across a thread list — the RPCs return the count per
   thread; the badges sum them. */
export function unreadTotal(threads: readonly { unread_count: number }[]): number {
  return threads.reduce((sum, t) => sum + (t.unread_count || 0), 0)
}

/* Badge label — caps at 99 like every messaging UI. */
export function unreadBadgeLabel(count: number): string {
  if (count <= 0) return ''
  return count > 99 ? '99+' : String(count)
}

/* The compose form encodes each option as `${registration_id}:${staff_id}`
   with an empty staff_id for the school inbox. */
export function encodeRecipient(registrationId: string, staffId: string | null): string {
  return `${registrationId}:${staffId ?? ''}`
}

export function decodeRecipient(raw: string): { registrationId: string; staffId: string | null } | null {
  const idx = raw.indexOf(':')
  if (idx <= 0) return null
  const registrationId = raw.slice(0, idx).trim()
  const staffId = raw.slice(idx + 1).trim()
  if (!/^[0-9a-f-]{36}$/i.test(registrationId)) return null
  if (staffId !== '' && !/^[0-9a-f-]{36}$/i.test(staffId)) return null
  return { registrationId, staffId: staffId === '' ? null : staffId }
}

/* Bubble alignment: the viewer's own side always renders on the right. */
export function isOwnMessage(senderRole: 'PARENT' | 'STAFF', viewerRole: 'PARENT' | 'STAFF'): boolean {
  return senderRole === viewerRole
}
