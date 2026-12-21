'use server'

import { revalidatePath } from 'next/cache'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import { isUuid } from '@/lib/admin/access'
import { requireStaff } from './auth'
import { staffDataClient } from './data'
import {
  CALENDAR_DESCRIPTION_MAX,
  CALENDAR_TITLE_MAX,
  isCalendarDate,
  isCalendarEventKind,
} from '@/lib/calendar'
import type { StaffActionState } from './actions'
import type { CalendarEventKind } from '@/types/calendar'

const idle: StaffActionState = { ok: false, error: null, message: null }

/* Every active staff role manages the agenda — the brief names staf, admin,
   and kepsek as editors (a guru owns her rombel's items), and the
   migration-20 RLS policy enforces the same rule at the database. The
   app boundary here is requireStaff(): a parent or anon calling the action's
   POST endpoint is redirected before any write is attempted. */

function readEventForm(formData: FormData) {
  const id = String(formData.get('eventId') ?? '').trim()
  const title = String(formData.get('title') ?? '').trim()
  const kind = String(formData.get('kind') ?? '').trim()
  const startDate = String(formData.get('startDate') ?? '').trim()
  const endDate = String(formData.get('endDate') ?? '').trim() || startDate
  const description = String(formData.get('description') ?? '').trim()
  const isPublic = formData.get('isPublic') !== null
  const rombelId = String(formData.get('rombelId') ?? '').trim()

  if (id && !isUuid(id)) return { error: 'Agenda tidak valid.' } as const
  if (!title || title.length > CALENDAR_TITLE_MAX) {
    return { error: `Judul wajib diisi (maksimal ${CALENDAR_TITLE_MAX} karakter).` } as const
  }
  if (!isCalendarEventKind(kind)) {
    return { error: 'Jenis agenda tidak valid.' } as const
  }
  if (!isCalendarDate(startDate) || !isCalendarDate(endDate)) {
    return { error: 'Tanggal tidak valid.' } as const
  }
  if (endDate < startDate) {
    return { error: 'Tanggal selesai tidak boleh mendahului tanggal mulai.' } as const
  }
  if (description.length > CALENDAR_DESCRIPTION_MAX) {
    return { error: `Deskripsi maksimal ${CALENDAR_DESCRIPTION_MAX} karakter.` } as const
  }
  if (rombelId && !isUuid(rombelId)) {
    return { error: 'Rombel tidak valid.' } as const
  }
  return {
    error: null,
    id: id || null,
    row: {
      title,
      kind: kind as CalendarEventKind,
      start_date: startDate,
      end_date: endDate,
      description: description || null,
      is_public: isPublic,
      rombel_id: rombelId || null,
    },
  } as const
}

function friendlyCalendarError(message: string): string {
  if (message.toLowerCase().includes('row-level security')) {
    return 'Anda tidak berwenang mengubah agenda ini.'
  }
  if (message.toLowerCase().includes('calendar_events_end_date')
    || message.toLowerCase().includes('check')) {
    return 'Periksa kembali isian agenda — tanggal selesai harus setelah tanggal mulai.'
  }
  return 'Gagal menyimpan agenda — periksa kembali isiannya.'
}

export async function calendarSaveAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  if (!isSupabaseConfigured()) {
    return { ...idle, error: 'Layanan belum dikonfigurasi.' }
  }
  const identity = await requireStaff()
  const parsed = readEventForm(formData)
  if (parsed.error) return { ...idle, error: parsed.error }

  const supabase = await staffDataClient(identity)
  if (parsed.id) {
    const { error: e } = await supabase
      .from('calendar_events')
      .update({ ...parsed.row, updated_at: new Date().toISOString() })
      .eq('id', parsed.id)
    if (e) return { ...idle, error: friendlyCalendarError(e.message) }
    revalidatePath('/staf/agenda')
    revalidatePath('/agenda')
    return { ok: true, error: null, message: 'Agenda diperbarui.' }
  }
  const { error: e } = await supabase
    .from('calendar_events')
    .insert(parsed.row)
  if (e) return { ...idle, error: friendlyCalendarError(e.message) }
  revalidatePath('/staf/agenda')
  revalidatePath('/agenda')
  return { ok: true, error: null, message: 'Agenda ditambahkan.' }
}

export async function calendarDeleteAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  if (!isSupabaseConfigured()) {
    return { ...idle, error: 'Layanan belum dikonfigurasi.' }
  }
  const identity = await requireStaff()
  const id = String(formData.get('eventId') ?? '').trim()
  if (!isUuid(id)) return { ...idle, error: 'Agenda tidak valid.' }

  const supabase = await staffDataClient(identity)
  const { error: e } = await supabase
    .from('calendar_events')
    .delete()
    .eq('id', id)
  if (e) return { ...idle, error: friendlyCalendarError(e.message) }
  revalidatePath('/staf/agenda')
  revalidatePath('/agenda')
  return { ok: true, error: null, message: 'Agenda dihapus.' }
}
