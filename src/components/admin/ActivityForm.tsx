'use client'

import { useActionState, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AlertDialog } from '@base-ui/react/alert-dialog'
import { Checkbox } from '@base-ui/react/checkbox'
import { Check, CircleAlert, Trash2 } from 'lucide-react'
import { DatePicker, FormSelect, type SelectOption } from '@/components/form-controls'
import { SubmitButton } from '@/components/submit-button'
import {
  deleteActivityAction,
  saveActivityAction,
  type ActivityFormState,
} from '@/lib/admin/activity-actions'
import {
  ACTIVITY_BODY_MAX,
  ACTIVITY_TITLE_MAX,
  type TargetableRegistration,
} from '@/lib/admin/activities'
import { ACTIVITY_STATUS_LABELS } from '@/lib/admin/format'
import { childDisplayName } from '@/lib/registration-documents'
import { ACTIVITY_STATUSES, type ActivityPost } from '@/types/activity'

const initialState: ActivityFormState = { ok: false, error: null }

const statusOptions: SelectOption[] = ACTIVITY_STATUSES.map((s) => ({
  value: s,
  label: ACTIVITY_STATUS_LABELS[s],
}))

function targetLabel(reg: TargetableRegistration): string {
  return `${childDisplayName(reg.child_nickname, reg.child_full_name)} — ${reg.registration_number} (${reg.program_applied})`
}

/* Authoring form for daily activity posts. The custom controls (DatePicker,
   FormSelect, Checkbox) are not form-associated, so their values are mirrored
   into hidden inputs that ride along with the form's FormData — the server
   action re-validates everything regardless. */
export function ActivityForm({
  post,
  targets,
  selectedTargets,
}: {
  post: ActivityPost | null
  targets: TargetableRegistration[]
  selectedTargets: string[]
}) {
  const [state, formAction, saving] = useActionState(saveActivityAction, initialState)
  const [activityDate, setActivityDate] = useState(post?.activity_date ?? '')
  const [status, setStatus] = useState(post?.status ?? 'DRAFT')
  const [selected, setSelected] = useState<string[]>(selectedTargets)
  const [targetQuery, setTargetQuery] = useState('')

  const filteredTargets = useMemo(() => {
    const q = targetQuery.trim().toLowerCase()
    if (!q) return targets
    return targets.filter((t) => targetLabel(t).toLowerCase().includes(q))
  }, [targets, targetQuery])

  const toggle = (id: string, checked: boolean) =>
    setSelected((prev) =>
      checked ? [...new Set([...prev, id])] : prev.filter((t) => t !== id)
    )

  return (
    <form action={formAction} className="adm-actform">
      {post && <input type="hidden" name="id" value={post.id} />}
      <input type="hidden" name="activityDate" value={activityDate} />
      <input type="hidden" name="status" value={status} />
      {selected.map((id) => (
        <input key={id} type="hidden" name="targets" value={id} />
      ))}

      <div className="adm-actform__fields">
        <div className="field">
          <label htmlFor="act-date">Tanggal Kegiatan</label>
          <DatePicker
            id="act-date"
            value={activityDate}
            onChange={setActivityDate}
            placeholder="Pilih tanggal"
          />
        </div>

        <div className="field">
          <label htmlFor="act-title">Judul</label>
          <input
            id="act-title"
            name="title"
            type="text"
            maxLength={ACTIVITY_TITLE_MAX}
            defaultValue={post?.title ?? ''}
            placeholder="Contoh: Bermain sensorik dengan pasir"
          />
        </div>

        <div className="field">
          <label htmlFor="act-body">Isi Kegiatan</label>
          <textarea
            id="act-body"
            name="body"
            maxLength={ACTIVITY_BODY_MAX}
            defaultValue={post?.body ?? ''}
            placeholder="Tuliskan kegiatan hari ini untuk orang tua…"
          />
        </div>

        <div className="field">
          <label htmlFor="act-status">Status</label>
          <FormSelect
            id="act-status"
            value={status}
            onChange={(v) => setStatus(v === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT')}
            options={statusOptions}
            placeholder="Pilih status"
          />
          <p className="field__hint">
            Draf tidak tampil ke orang tua. Terbit berarti langsung terlihat
            oleh orang tua yang tertaut ke pendaftaran sasaran.
          </p>
        </div>

        <SubmitButton
          pending={saving}
          pendingLabel="Menyimpan…"
          className="mx-btn mx-btn--primary"
        >
          {post ? 'Simpan Perubahan' : 'Simpan Kegiatan'}
        </SubmitButton>

        {state.ok && !saving && (
          <p className="adm-flash adm-flash--ok" role="status">
            Perubahan tersimpan.
          </p>
        )}
        {state.error && (
          <p className="field__err" role="alert">
            <CircleAlert aria-hidden="true" />
            {state.error}
          </p>
        )}
      </div>

      <fieldset className="adm-actform__targets">
        <legend>Sasaran (Pendaftaran)</legend>
        <p className="field__hint">
          Pilih anak yang kegiatannya dibagikan — orang tua hanya melihat
          kiriman untuk pendaftaran yang tertaut ke akun mereka.
        </p>
        <div className="adm-search act-targets__search">
          <input
            type="search"
            value={targetQuery}
            onChange={(e) => setTargetQuery(e.target.value)}
            placeholder="Cari nama / no. registrasi…"
            aria-label="Cari pendaftaran sasaran"
          />
        </div>
        <ul className="act-targets__list">
          {filteredTargets.map((reg) => (
            <li key={reg.id}>
              <label className="adm-check">
                <Checkbox.Root
                  className="adm-check__box"
                  checked={selected.includes(reg.id)}
                  onCheckedChange={(checked) => toggle(reg.id, checked === true)}
                  aria-label={targetLabel(reg)}
                >
                  <Checkbox.Indicator className="adm-check__mark">
                    <Check aria-hidden="true" />
                  </Checkbox.Indicator>
                </Checkbox.Root>
                <span>{targetLabel(reg)}</span>
              </label>
            </li>
          ))}
          {filteredTargets.length === 0 && (
            <li className="act-targets__empty">Tidak ada pendaftaran yang cocok.</li>
          )}
        </ul>
        <p className="field__hint">{selected.length} pendaftaran dipilih.</p>
      </fieldset>
    </form>
  )
}

/* Permanent delete behind an explicit confirm dialog — same pattern as
   DocumentList. */
export function DeleteActivityButton({ post }: { post: ActivityPost }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const remove = () => {
    setError(null)
    startTransition(async () => {
      const result = await deleteActivityAction(post.id)
      if (result.ok) {
        router.push('/admin/activities')
        router.refresh()
      } else {
        setError(result.error ?? 'Gagal menghapus kegiatan.')
      }
    })
  }

  return (
    <>
      <button
        type="button"
        className="mx-btn mx-btn--ghost adm-docs__delete"
        onClick={() => setOpen(true)}
      >
        <Trash2 aria-hidden="true" /> Hapus
      </button>
      {error && (
        <p className="field__err" role="alert">
          <CircleAlert aria-hidden="true" />
          {error}
        </p>
      )}

      <AlertDialog.Root open={open} onOpenChange={setOpen}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="adm-dialog__backdrop" />
          <AlertDialog.Popup className="adm-dialog">
            <AlertDialog.Title className="adm-dialog__title">
              Hapus kegiatan?
            </AlertDialog.Title>
            <AlertDialog.Description className="adm-dialog__desc">
              “{post.title}” akan dihapus permanen beserta sasarannya.
              Tindakan ini tidak dapat dibatalkan.
            </AlertDialog.Description>
            <div className="adm-dialog__actions">
              <AlertDialog.Close className="mx-btn mx-btn--ghost" disabled={pending}>
                Batal
              </AlertDialog.Close>
              <SubmitButton
                type="button"
                pending={pending}
                pendingLabel="Menghapus…"
                className="mx-btn mx-btn--primary"
                onClick={remove}
              >
                Hapus
              </SubmitButton>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  )
}
