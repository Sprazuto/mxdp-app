'use server'

import { revalidatePath } from 'next/cache'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import { isUuid } from '@/lib/admin/access'
import { requireStaff } from './auth'
import { isLeaderRole } from './access'
import { staffDataClient } from './data'
import { isScheduleDay, isScheduleTime } from './schedule'
import type { StaffActionState } from './actions'
import type { ScheduleDay } from '@/types/teaching-schedule'

const idle: StaffActionState = { ok: false, error: null, message: null }

/* Schedule writes are leader work (kepsek/admin). The role check here is
   the app boundary; migration-15 RLS is the database boundary — a guru or
   parent calling the action's POST endpoint directly is denied twice. */
async function requireScheduleLeader() {
  const identity = await requireStaff()
  if (!isLeaderRole(identity.role)) {
    return {
      identity,
      error: 'Hanya kepala sekolah atau admin yang bisa mengubah jadwal.',
    } as const
  }
  return { identity, error: null } as const
}

function readScheduleForm(formData: FormData) {
  const id = String(formData.get('scheduleId') ?? '').trim()
  const staffId = String(formData.get('staffId') ?? '').trim()
  const rombelId = String(formData.get('rombelId') ?? '').trim()
  const dayRaw = String(formData.get('dayOfWeek') ?? '').trim()
  const startTime = String(formData.get('startTime') ?? '').trim()
  const endTime = String(formData.get('endTime') ?? '').trim()
  const subject = String(formData.get('subject') ?? '').trim()

  if (id && !isUuid(id)) return { error: 'Jadwal tidak valid.' } as const
  if (!isUuid(staffId)) return { error: 'Guru tidak valid.' } as const
  if (!isUuid(rombelId)) return { error: 'Rombel tidak valid.' } as const
  const day = Number(dayRaw)
  if (!isScheduleDay(day)) return { error: 'Hari harus Senin–Jumat.' } as const
  if (!isScheduleTime(startTime) || !isScheduleTime(endTime)) {
    return { error: 'Format jam tidak valid (HH:MM).' } as const
  }
  if (endTime <= startTime) {
    return { error: 'Jam selesai harus lebih akhir dari jam mulai.' } as const
  }
  if (subject.length > 120) {
    return { error: 'Mapel/aktivitas maksimal 120 karakter.' } as const
  }
  return {
    error: null,
    id: id || null,
    row: {
      staff_id: staffId,
      rombel_id: rombelId,
      day_of_week: day as ScheduleDay,
      start_time: startTime,
      end_time: endTime,
      subject: subject || null,
    },
  } as const
}

function friendlyScheduleError(message: string): string {
  /* The overlap trigger raises check_violation with an Indonesian detail;
     surface that wording instead of a generic failure. */
  if (message.toLowerCase().includes('bentrok')) return message
  if (message.toLowerCase().includes('row-level security')) {
    return 'Anda tidak berwenang mengubah jadwal ini.'
  }
  return 'Gagal menyimpan jadwal — periksa kembali isiannya.'
}

export async function scheduleSaveAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  if (!isSupabaseConfigured()) {
    return { ...idle, error: 'Layanan belum dikonfigurasi.' }
  }
  const { identity, error } = await requireScheduleLeader()
  if (error) return { ...idle, error }
  const parsed = readScheduleForm(formData)
  if (parsed.error) return { ...idle, error: parsed.error }

  const supabase = await staffDataClient(identity)
  if (parsed.id) {
    const { error: e } = await supabase
      .from('teaching_schedules')
      .update({ ...parsed.row, updated_at: new Date().toISOString() })
      .eq('id', parsed.id)
    if (e) return { ...idle, error: friendlyScheduleError(e.message) }
    revalidatePath('/staf/jadwal')
    return { ok: true, error: null, message: 'Jadwal diperbarui.' }
  }
  const { error: e } = await supabase
    .from('teaching_schedules')
    .insert(parsed.row)
  if (e) return { ...idle, error: friendlyScheduleError(e.message) }
  revalidatePath('/staf/jadwal')
  return { ok: true, error: null, message: 'Jadwal ditambahkan.' }
}

export async function scheduleDeleteAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  if (!isSupabaseConfigured()) {
    return { ...idle, error: 'Layanan belum dikonfigurasi.' }
  }
  const { identity, error } = await requireScheduleLeader()
  if (error) return { ...idle, error }
  const id = String(formData.get('scheduleId') ?? '').trim()
  if (!isUuid(id)) return { ...idle, error: 'Jadwal tidak valid.' }

  const supabase = await staffDataClient(identity)
  const { error: e } = await supabase
    .from('teaching_schedules')
    .delete()
    .eq('id', id)
  if (e) return { ...idle, error: friendlyScheduleError(e.message) }
  revalidatePath('/staf/jadwal')
  return { ok: true, error: null, message: 'Jadwal dihapus.' }
}
