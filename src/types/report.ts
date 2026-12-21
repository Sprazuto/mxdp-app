/* Row shapes mirror supabase/migrations/16_progress_reports.sql
   column-for-column; keep in sync with the migration. Shared by the staff
   portal (authoring) and the parent portal (published read surface). */

export const PROGRESS_REPORT_ASPECTS = [
  'MOTORIK',
  'BAHASA',
  'SOSIAL',
  'KOGNITIF',
  'AGAMA_MORAL',
] as const
export type ProgressReportAspect = (typeof PROGRESS_REPORT_ASPECTS)[number]

export const PROGRESS_REPORT_STATUSES = ['DRAFT', 'PUBLISHED'] as const
export type ProgressReportStatus = (typeof PROGRESS_REPORT_STATUSES)[number]

/* Narrative per aspect — stored as a JSONB object keyed by the fixed aspect
   set; an aspect with no text is simply absent from the map. */
export type ProgressReportAspects = Partial<Record<ProgressReportAspect, string>>

/* Exactly the columns migration 16 grants to `authenticated` — audit
   columns and seed_tag stay service-role only. */
export interface ProgressReport {
  id: string
  registration_id: string
  rombel_id: string | null
  staff_id: string | null
  period: string
  aspects: ProgressReportAspects
  notes: string | null
  status: ProgressReportStatus
  published_at: string | null
  created_at: string
  updated_at: string
}

/* Parent-facing slice — the same grant set, minus what /dasbor does not
   render (staff_id, rombel_id, created_at/updated_at). A parent only ever
   sees status='PUBLISHED' rows for her linked children. */
export interface ParentProgressReport {
  id: string
  registration_id: string
  period: string
  aspects: ProgressReportAspects
  notes: string | null
  status: ProgressReportStatus
  published_at: string | null
}
