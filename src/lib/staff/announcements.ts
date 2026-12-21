/* Pure helpers for the staff announcement board (migration 17) — no next/*
   or supabase imports so the module stays unit-testable under `node --test`,
   same contract as access.ts. */

export const ANNOUNCEMENT_TITLE_MAX = 200
export const ANNOUNCEMENT_BODY_MAX = 10000

export interface AnnouncementLike {
  pinned: boolean
  published_at: string
  expires_at: string | null
}

/* The board's live window — mirrors the migration-17 "Staff read live
   announcements" policy and the staff_announcements_feed() WHERE clause. */
export function announcementIsLive(a: AnnouncementLike, now: Date = new Date()): boolean {
  const published = new Date(a.published_at).getTime()
  if (Number.isNaN(published) || published > now.getTime()) return false
  if (!a.expires_at) return true
  const expires = new Date(a.expires_at).getTime()
  return !Number.isNaN(expires) && expires > now.getTime()
}

export type AnnouncementPhase = 'scheduled' | 'live' | 'expired'

/* Management-list lifecycle label — leaders see every row, so they need to
   know where each one sits relative to its live window. */
export function announcementPhase(
  a: AnnouncementLike,
  now: Date = new Date()
): AnnouncementPhase {
  const published = new Date(a.published_at).getTime()
  if (Number.isNaN(published) || published > now.getTime()) return 'scheduled'
  if (a.expires_at) {
    const expires = new Date(a.expires_at).getTime()
    if (!Number.isNaN(expires) && expires <= now.getTime()) return 'expired'
  }
  return 'live'
}

/* Board order: pinned first, newest published_at inside each group. Sorts a
   copy — the input array is never mutated. */
export function sortAnnouncements<T extends AnnouncementLike>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
    return new Date(b.published_at).getTime() - new Date(a.published_at).getTime()
  })
}

/* datetime-local form values arrive as "YYYY-MM-DDTHH:MM" in the browser's
   local timezone; the school operates in WIB, so interpret naive input as
   Asia/Jakarta wall time before storing it as a timestamptz. Returns null
   for empty (the field is optional) and undefined for unparseable input so
   the action can reject it distinctly. */
export function parseLocalDateTimeWib(raw: string): string | null | undefined {
  const value = raw.trim()
  if (!value) return null
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/)
  if (!m) return undefined
  const [, y, mo, d, h, mi, s] = m
  const iso = `${y}-${mo}-${d}T${h}:${mi}:${s ?? '00'}+07:00`
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return undefined
  return date.toISOString()
}

/* "D MMM YYYY, HH:MM" in Asia/Jakarta — the board always speaks WIB
   regardless of where the server or browser sits. */
export function formatDateTimeWib(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return `${d.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  })} WIB`
}

/* "YYYY-MM-DDTHH:MM" wall time in Asia/Jakarta — the value a datetime-local
   input needs to prefill an edit form for a stored timestamptz. */
export function toLocalInputWib(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`
}
