'use server'

import { revalidatePath } from 'next/cache'
import { createSupabaseAuthClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/admin/access'
import { requireStaff } from './auth'
import type { StaffActionState } from './actions'
import {
  validateAspects,
  validatePeriod,
  validateReportNotes,
} from './report-utils'
import { getStudent } from './data'
import { getReport } from './report-data'

const idle: StaffActionState = { ok: false, error: null, message: null }

/* Report authoring is a GURU-only write path — leaders observe, and the
   admin-fallback session (env allowlist, no staff row) has no staff_id to
   attribute. The migration-16 RLS policies still enforce rombel scope on
   every statement; these checks only produce friendlier errors. */
async function requireReportAuthor() {
  const identity = await requireStaff()
  if (identity.role !== 'GURU' || !identity.staff) {
    return { identity, error: 'Hanya guru yang menulis laporan perkembangan.' } as const
  }
  return { identity, error: null } as const
}

function revalidateReportPaths(registrationId: string, rombelId: string | null) {
  revalidatePath('/staf')
  revalidatePath('/staf/laporan')
  if (rombelId) revalidatePath(`/staf/laporan/kelas/${rombelId}`)
  revalidatePath(`/staf/laporan/siswa/${registrationId}`)
}

/* Create or update one report. `intent=publish` writes the content AND
   marks it PUBLISHED in one statement; `intent=draft` keeps the row's
   current status so editing a published report does not silently retract
   it. published_at is stamped on first publish and never rewritten —
   same convention as activity_posts. */
export async function saveProgressReportAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  const { identity, error } = await requireReportAuthor()
  if (error) return { ...idle, error }

  const reportId = String(formData.get('reportId') ?? '').trim()
  const registrationId = String(formData.get('registrationId') ?? '').trim()
  const intent = String(formData.get('intent') ?? '').trim()
  if (intent !== 'draft' && intent !== 'publish') {
    return { ...idle, error: 'Aksi tidak dikenal.' }
  }
  const period = validatePeriod(String(formData.get('period') ?? ''))
  if (!period.ok) return { ...idle, error: period.error }
  const aspects = validateAspects(
    Object.fromEntries(
      [...formData.keys()]
        .filter((k) => k.startsWith('aspect_'))
        .map((k) => [k, String(formData.get(k) ?? '')])
    )
  )
  if (!aspects.ok) return { ...idle, error: aspects.error }
  const notes = validateReportNotes(String(formData.get('notes') ?? ''))
  if (!notes.ok) return { ...idle, error: notes.error }

  const supabase = await createSupabaseAuthClient()
  const now = new Date().toISOString()

  if (reportId) {
    /* Update path — the row must resolve under RLS (own rombel) and the
       student's rombel may not be re-pointed (no UPDATE grant on
       registration_id/rombel_id/staff_id anyway). */
    if (!isUuid(reportId)) return { ...idle, error: 'Laporan tidak valid.' }
    const existing = await getReport(supabase, reportId).catch(() => null)
    if (!existing) return { ...idle, error: 'Laporan tidak ditemukan atau bukan wewenang Anda.' }
    const status =
      intent === 'publish' ? 'PUBLISHED' : existing.status
    const published_at =
      status === 'PUBLISHED' ? (existing.published_at ?? now) : existing.published_at
    const { error: e } = await supabase
      .from('progress_reports')
      .update({
        period: period.value,
        aspects: aspects.value,
        notes: notes.value,
        status,
        published_at,
        updated_at: now,
      })
      .eq('id', reportId)
    if (e) return { ...idle, error: 'Gagal menyimpan laporan.' }
    revalidateReportPaths(existing.registration_id, existing.rombel_id)
    revalidatePath(`/staf/laporan/${reportId}`)
    return {
      ok: true,
      error: null,
      message: status === 'PUBLISHED' ? 'Laporan terbit.' : 'Draf laporan tersimpan.',
    }
  }

  /* Create path — the student must resolve under RLS (own rombel); her
     current rombel_id is snapshot onto the report. */
  if (!isUuid(registrationId)) return { ...idle, error: 'Siswa tidak valid.' }
  const student = await getStudent(supabase, registrationId).catch(() => null)
  if (!student?.rombel_id) {
    return { ...idle, error: 'Siswa tidak ditemukan atau belum masuk rombel Anda.' }
  }
  const status = intent === 'publish' ? 'PUBLISHED' : 'DRAFT'
  const { data, error: e } = await supabase
    .from('progress_reports')
    .insert({
      registration_id: student.id,
      rombel_id: student.rombel_id,
      staff_id: identity.staff!.id,
      period: period.value,
      aspects: aspects.value,
      notes: notes.value,
      status,
      published_at: status === 'PUBLISHED' ? now : null,
    })
    .select('id')
  if (e) {
    return {
      ...idle,
      error: e.code === '23505'
        ? 'Laporan untuk periode ini sudah ada — buka dan ubah laporan tersebut.'
        : 'Gagal menyimpan laporan.',
    }
  }
  const newId = (data?.[0] as { id: string } | undefined)?.id
  revalidateReportPaths(student.id, student.rombel_id)
  if (newId) revalidatePath(`/staf/laporan/${newId}`)
  return {
    ok: true,
    error: null,
    message: status === 'PUBLISHED' ? 'Laporan terbit.' : 'Draf laporan tersimpan.',
  }
}

/* Publish / retract toggle. `intent` is 'publish' | 'unpublish'; content is
   untouched. Publishing requires at least one filled aspect — an empty
   report must never reach parents. */
export async function setProgressReportStatusAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  const { error } = await requireReportAuthor()
  if (error) return { ...idle, error }

  const reportId = String(formData.get('reportId') ?? '').trim()
  const intent = String(formData.get('intent') ?? '').trim()
  if (!isUuid(reportId)) return { ...idle, error: 'Laporan tidak valid.' }
  if (intent !== 'publish' && intent !== 'unpublish') {
    return { ...idle, error: 'Aksi tidak dikenal.' }
  }

  const supabase = await createSupabaseAuthClient()
  const existing = await getReport(supabase, reportId).catch(() => null)
  if (!existing) return { ...idle, error: 'Laporan tidak ditemukan atau bukan wewenang Anda.' }

  if (intent === 'publish' && Object.keys(existing.aspects ?? {}).length === 0) {
    return { ...idle, error: 'Isi minimal satu aspek sebelum menerbitkan.' }
  }

  const status = intent === 'publish' ? 'PUBLISHED' : 'DRAFT'
  const now = new Date().toISOString()
  const { error: e } = await supabase
    .from('progress_reports')
    .update({
      status,
      published_at: status === 'PUBLISHED' ? (existing.published_at ?? now) : existing.published_at,
      updated_at: now,
    })
    .eq('id', reportId)
  if (e) return { ...idle, error: 'Gagal mengubah status laporan.' }
  revalidateReportPaths(existing.registration_id, existing.rombel_id)
  revalidatePath(`/staf/laporan/${reportId}`)
  return {
    ok: true,
    error: null,
    message: intent === 'publish' ? 'Laporan terbit.' : 'Laporan kembali menjadi draft.',
  }
}

/* Draft-only delete — the migration-16 DELETE policy also rejects
   published rows; we check first so the error reads naturally. */
export async function deleteProgressReportAction(
  _prev: StaffActionState,
  formData: FormData
): Promise<StaffActionState> {
  const { error } = await requireReportAuthor()
  if (error) return { ...idle, error }
  const reportId = String(formData.get('reportId') ?? '').trim()
  if (!isUuid(reportId)) return { ...idle, error: 'Laporan tidak valid.' }

  const supabase = await createSupabaseAuthClient()
  const existing = await getReport(supabase, reportId).catch(() => null)
  if (!existing) return { ...idle, error: 'Laporan tidak ditemukan atau bukan wewenang Anda.' }
  if (existing.status !== 'DRAFT') {
    return { ...idle, error: 'Tarik laporan ke draft dulu sebelum menghapus.' }
  }
  const { error: e } = await supabase
    .from('progress_reports')
    .delete()
    .eq('id', reportId)
  if (e) return { ...idle, error: 'Gagal menghapus draft.' }
  revalidateReportPaths(existing.registration_id, existing.rombel_id)
  return { ok: true, error: null, message: 'Draft laporan dihapus.' }
}
