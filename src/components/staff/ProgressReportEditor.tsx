'use client'

import { useActionState, useId } from 'react'
import { CircleAlert, Send, Trash2 } from 'lucide-react'
import {
  deleteProgressReportAction,
  saveProgressReportAction,
  setProgressReportStatusAction,
} from '@/lib/staff/report-actions'
import type { StaffActionState } from '@/lib/staff/actions'
import {
  PROGRESS_ASPECT_LABELS,
  PROGRESS_REPORT_STATUS_LABELS,
} from '@/lib/staff/report-utils'
import { SubmitButton } from '@/components/submit-button'
import { StatusChip } from '@/components/admin/ui'
import { PROGRESS_REPORT_ASPECTS, type ProgressReport } from '@/types/report'

const initial: StaffActionState = { ok: false, error: null, message: null }

function ActionFeedback({ state }: { state: StaffActionState }) {
  if (!state.error && !state.message) return null
  return (
    <p className={`field__hint ${state.error ? 'field__err' : ''}`} role="status">
      {state.error && <CircleAlert aria-hidden="true" />}
      {state.error ?? state.message}
    </p>
  )
}

/* Guru report editor — one card both for a new report (no `report` prop,
   `registrationId` required) and for editing an existing one. "Simpan
   draf"/"Simpan" never changes the publish state; "Terbitkan" writes the
   content and flips PUBLISHED in the same submit. Status and delete are
   separate small forms because <form> cannot nest. */
export function ProgressReportEditor({
  report,
  registrationId,
  periodSuggestions,
}: {
  report?: ProgressReport
  registrationId?: string
  periodSuggestions: string[]
}) {
  const datalistId = useId()
  const [saveState, saveAction] = useActionState(
    saveProgressReportAction,
    initial
  )
  const [statusState, statusAction] = useActionState(
    setProgressReportStatusAction,
    initial
  )
  const [deleteState, deleteAction] = useActionState(
    deleteProgressReportAction,
    initial
  )
  const published = report?.status === 'PUBLISHED'

  return (
    <section className="mx-card adm-docs stf-report" aria-labelledby="stf-report-form">
      <div className="stf-report__head">
        <h2 id="stf-report-form">
          {report ? 'Ubah laporan' : 'Laporan baru'}
        </h2>
        {report && (
          <StatusChip
            status={report.status}
            label={PROGRESS_REPORT_STATUS_LABELS[report.status]}
          />
        )}
      </div>

      <form action={saveAction}>
        {report ? (
          <input type="hidden" name="reportId" value={report.id} />
        ) : (
          <input type="hidden" name="registrationId" value={registrationId} />
        )}
        <div className="field">
          <label htmlFor="report-period">Periode</label>
          <input
            id="report-period"
            name="period"
            type="text"
            required
            maxLength={60}
            defaultValue={report?.period ?? ''}
            list={datalistId}
            placeholder="Semester Ganjil 2025/2026"
          />
          <datalist id={datalistId}>
            {periodSuggestions.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </div>

        <fieldset className="stf-report__aspects">
          <legend>Aspek perkembangan</legend>
          {PROGRESS_REPORT_ASPECTS.map((aspect) => (
            <div className="field" key={aspect}>
              <label htmlFor={`aspect-${aspect}`}>
                {PROGRESS_ASPECT_LABELS[aspect]}
              </label>
              <textarea
                id={`aspect-${aspect}`}
                name={`aspect_${aspect}`}
                maxLength={2000}
                defaultValue={report?.aspects?.[aspect] ?? ''}
                placeholder="Capaian & dukungan perkembangan anak…"
              />
            </div>
          ))}
        </fieldset>

        <div className="field">
          <label htmlFor="report-notes">
            Catatan <span className="opt">(opsional)</span>
          </label>
          <textarea
            id="report-notes"
            name="notes"
            maxLength={2000}
            defaultValue={report?.notes ?? ''}
            placeholder="Catatan umum untuk orang tua…"
          />
        </div>

        <div className="stf-report__actions">
          <SubmitButton
            name="intent"
            value="draft"
            pendingLabel="Menyimpan…"
            className="mx-btn mx-btn--ghost"
          >
            {published ? 'Simpan perubahan' : 'Simpan draf'}
          </SubmitButton>
          {!published && (
            <SubmitButton
              name="intent"
              value="publish"
              pendingLabel="Menerbitkan…"
              className="mx-btn mx-btn--primary"
            >
              <Send aria-hidden="true" /> Terbitkan
            </SubmitButton>
          )}
        </div>
        <ActionFeedback state={saveState} />
      </form>

      {report && (
        <div className="stf-report__footer">
          {published && (
            <form action={statusAction} className="stf-report__mini">
              <input type="hidden" name="reportId" value={report.id} />
              <input type="hidden" name="intent" value="unpublish" />
              <SubmitButton
                pendingLabel="Menarik…"
                className="mx-btn mx-btn--ghost"
              >
                Tarik ke draft
              </SubmitButton>
              <ActionFeedback state={statusState} />
            </form>
          )}
          {!published && (
            <form
              action={deleteAction}
              className="stf-report__mini"
              onSubmit={(e) => {
                if (!window.confirm('Hapus draft laporan ini?')) e.preventDefault()
              }}
            >
              <input type="hidden" name="reportId" value={report.id} />
              <SubmitButton
                pendingLabel="Menghapus…"
                className="mx-btn mx-btn--ghost stf-report__danger"
              >
                <Trash2 aria-hidden="true" /> Hapus draft
              </SubmitButton>
              <ActionFeedback state={deleteState} />
            </form>
          )}
        </div>
      )}
    </section>
  )
}
