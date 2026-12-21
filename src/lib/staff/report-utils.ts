/* Pure helpers for progress reports (laporan perkembangan) — no next/* or
   supabase imports so the module stays unit-testable under plain
   `node --test`. The bounds mirror the CHECK constraints in migration 16;
   keep them in sync. */
import {
  PROGRESS_REPORT_ASPECTS,
  type ProgressReportAspect,
  type ProgressReportAspects,
  type ProgressReportStatus,
} from '../../types/report.ts'

export const PROGRESS_ASPECT_LABELS: Record<ProgressReportAspect, string> = {
  MOTORIK: 'Motorik',
  BAHASA: 'Bahasa',
  SOSIAL: 'Sosial-Emosional',
  KOGNITIF: 'Kognitif',
  AGAMA_MORAL: 'Agama & Moral',
}

export const PROGRESS_REPORT_STATUS_LABELS: Record<ProgressReportStatus, string> = {
  DRAFT: 'Draft',
  PUBLISHED: 'Terbit',
}

export const PERIOD_MAX = 60
export const ASPECT_TEXT_MAX = 2000
export const REPORT_NOTES_MAX = 2000

/* Period suggestions for the editor's datalist — the two semesters of the
   rombel's academic year plus their mid-term checkpoints. */
export function periodSuggestions(academicYear: string | null | undefined): string[] {
  const year = academicYear?.trim()
  const base = ['Tengah Semester Ganjil', 'Semester Ganjil', 'Tengah Semester Genap', 'Semester Genap']
  return year ? base.map((b) => `${b} ${year}`) : base
}

export interface FieldResult {
  ok: boolean
  value: string
  error: string | null
}

const ok = (value: string): FieldResult => ({ ok: true, value, error: null })
const bad = (error: string): FieldResult => ({ ok: false, value: '', error })

export function validatePeriod(raw: string): FieldResult {
  const value = raw.trim().replace(/\s+/g, ' ')
  if (!value) return bad('Periode wajib diisi.')
  if (value.length > PERIOD_MAX) return bad(`Periode maksimal ${PERIOD_MAX} karakter.`)
  return ok(value)
}

export function validateReportNotes(raw: string): { ok: boolean; value: string | null; error: string | null } {
  const value = raw.trim()
  if (value.length > REPORT_NOTES_MAX) {
    return { ok: false, value: null, error: `Catatan maksimal ${REPORT_NOTES_MAX} karakter.` }
  }
  return { ok: true, value: value || null, error: null }
}

/* Collects the five aspect texts from a {aspect_KEY: text} field map.
   Unknown keys are ignored, empty aspects are dropped — at least one
   non-empty aspect is required for the report to mean anything. */
export function validateAspects(
  raw: Record<string, string>
): { ok: true; value: ProgressReportAspects } | { ok: false; error: string } {
  const value: ProgressReportAspects = {}
  for (const key of PROGRESS_REPORT_ASPECTS) {
    const text = (raw[`aspect_${key}`] ?? '').trim()
    if (!text) continue
    if (text.length > ASPECT_TEXT_MAX) {
      return {
        ok: false,
        error: `Catatan ${PROGRESS_ASPECT_LABELS[key]} maksimal ${ASPECT_TEXT_MAX} karakter.`,
      }
    }
    value[key] = text
  }
  if (Object.keys(value).length === 0) {
    return { ok: false, error: 'Isi minimal satu aspek perkembangan.' }
  }
  return { ok: true, value }
}
