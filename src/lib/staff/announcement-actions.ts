'use server'

import { revalidatePath } from 'next/cache'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { isUuid } from '@/lib/admin/access'
import type { StaffIdentity } from './auth'
import { requireStaff } from './auth'
import { isLeaderRole } from './access'
import {
  ANNOUNCEMENT_BODY_MAX,
  ANNOUNCEMENT_TITLE_MAX,
  parseLocalDateTimeWib,
} from './announcements'
import type { StaffActionState } from './actions'

const idle: StaffActionState = { ok: false, error: null, message: null }

/* Announcement writes are leader-only — the same gate the migration-17
   policies enforce at the database boundary. */
async function requireLeader(): Promise<{ identity: StaffIdentity } | { error: string }> {
  const identity = await requireStaff()
  if (!isLeaderRole(identity.role)) {
    return { error: 'Hanya kepala sekolah atau admin yang mengelola pengumuman.' }
  }
  return { identity }
}

/* A real staff row writes through the cookie-aware auth client so the
   migration-17 WITH CHECK proves authorship; the admin-fallback session
   (env allowlist, no staff row) writes through the service role with a
   NULL author — the same trust level the /admin area already grants it. */
function writeClient(identity: StaffIdentity) {
  if (identity.staff) return createSupabaseAuthClient()
  return Promise.resolve(createServiceRoleClient())
}

function auditFields(identity: StaffIdentity) {
  return { created_by: identity.user.id, updated_by: identity.user.id }
}

type ParsedFields =
  | { error: string }
  | {
      fields: {
        title: string
        body: string
        pinned: boolean
        published_at: string
        expires_at: string | null
      }
    }

function parseFields(formData: FormData): ParsedFields {
  const title = String(formData.get('title') ?? '').trim()
  const body = String(formData.get('body') ?? '').trim()
  const pinned = formData.get('pinned') === 'on'
  const publishedRaw = String(formData.get('published_at') ?? '')
  const expiresRaw = String(formData.get('expires_at') ?? '')
  if (title.length === 0 || title.length > ANNOUNCEMENT_TITLE_MAX) {
    return { error: `Judul wajib diisi (maks. ${ANNOUNCEMENT_TITLE_MAX} karakter).` } as const
  }
  if (body.length === 0 || body.length > ANNOUNCEMENT_BODY_MAX) {
    return { error: `Isi pengumuman wajib diisi (maks. ${ANNOUNCEMENT_BODY_MAX} karakter).` } as const
  }
  const published = parseLocalDateTimeWib(publishedRaw)
  if (published === undefined) return { error: 'Tanggal terbit tidak valid.' } as const
  const expires = parseLocalDateTimeWib(expiresRaw)
  if (expires === undefined) return { error: 'Tanggal kedaluwarsa tidak valid.' } as const
  if (published && expires && new Date(expires) <= new Date(published)) {
    return { error: 'Kedaluwarsa harus setelah tanggal terbit.' } as const
  }
  return {
    fields: {
      title,
      body,
      pinned,
      /* An empty input means "terbit sekarang"; an empty expiry stays
         open-ended. */
      published_at: published ?? new Date().toISOString(),
      expires_at: expires,
    },
  } as const
}

function refresh() {
  revalidatePath('/staf')
  revalidatePath('/staf/pengumuman')
}

export async function createAnnouncementAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  const gate = await requireLeader()
  if ('error' in gate) return { ...idle, error: gate.error }
  if (!isSupabaseConfigured()) return { ...idle, error: 'Layanan belum dikonfigurasi.' }
  const parsed = parseFields(formData)
  if ('error' in parsed) return { ...idle, error: parsed.error }
  const { identity } = gate
  const supabase = await writeClient(identity)
  const { error } = await supabase.from('staff_announcements').insert({
    ...parsed.fields,
    author_staff_id: identity.staff?.id ?? null,
    ...auditFields(identity),
  })
  if (error) return { ...idle, error: 'Gagal menerbitkan pengumuman.' }
  refresh()
  return { ok: true, error: null, message: 'Pengumuman diterbitkan.' }
}

export async function updateAnnouncementAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  const gate = await requireLeader()
  if ('error' in gate) return { ...idle, error: gate.error }
  if (!isSupabaseConfigured()) return { ...idle, error: 'Layanan belum dikonfigurasi.' }
  const id = String(formData.get('id') ?? '').trim()
  if (!isUuid(id)) return { ...idle, error: 'Pengumuman tidak valid.' }
  const parsed = parseFields(formData)
  if ('error' in parsed) return { ...idle, error: parsed.error }
  const supabase = await writeClient(gate.identity)
  const { error } = await supabase
    .from('staff_announcements')
    .update({ ...parsed.fields, updated_at: new Date().toISOString(), updated_by: gate.identity.user.id })
    .eq('id', id)
  if (error) return { ...idle, error: 'Gagal menyimpan perubahan.' }
  refresh()
  return { ok: true, error: null, message: 'Pengumuman diperbarui.' }
}

/* Pin/unpin — a dedicated narrow action so a pin tap never has to roundtrip
   the whole title/body through the form. */
export async function toggleAnnouncementPinAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  const gate = await requireLeader()
  if ('error' in gate) return { ...idle, error: gate.error }
  if (!isSupabaseConfigured()) return { ...idle, error: 'Layanan belum dikonfigurasi.' }
  const id = String(formData.get('id') ?? '').trim()
  const pinned = String(formData.get('pinned') ?? '') === 'true'
  if (!isUuid(id)) return { ...idle, error: 'Pengumuman tidak valid.' }
  const supabase = await writeClient(gate.identity)
  const { error } = await supabase
    .from('staff_announcements')
    .update({ pinned, updated_at: new Date().toISOString(), updated_by: gate.identity.user.id })
    .eq('id', id)
  if (error) return { ...idle, error: 'Gagal mengubah sematan.' }
  refresh()
  return {
    ok: true,
    error: null,
    message: pinned ? 'Pengumuman disematkan.' : 'Sematan dilepas.',
  }
}

export async function deleteAnnouncementAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  const gate = await requireLeader()
  if ('error' in gate) return { ...idle, error: gate.error }
  if (!isSupabaseConfigured()) return { ...idle, error: 'Layanan belum dikonfigurasi.' }
  const id = String(formData.get('id') ?? '').trim()
  if (!isUuid(id)) return { ...idle, error: 'Pengumuman tidak valid.' }
  const supabase = await writeClient(gate.identity)
  const { error } = await supabase.from('staff_announcements').delete().eq('id', id)
  if (error) return { ...idle, error: 'Gagal menghapus pengumuman.' }
  refresh()
  return { ok: true, error: null, message: 'Pengumuman dihapus.' }
}
