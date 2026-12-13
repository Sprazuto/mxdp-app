'use client'

import { useState, useTransition } from 'react'
import { CircleAlert } from 'lucide-react'
import { FormSelect, type SelectOption } from '@/components/form-controls'
import type { UpdateStatusState } from '@/lib/admin/actions'

type Action = (id: string, status: string) => Promise<UpdateStatusState>

export function StatusForm({
  id,
  current,
  options,
  action,
}: {
  id: string
  current: string
  options: SelectOption[]
  action: Action
}) {
  const [value, setValue] = useState(current)
  const [saved, setSaved] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const dirty = value !== current

  const submit = () => {
    setSaved(null)
    setError(null)
    startTransition(async () => {
      const result = await action(id, value)
      if (result.ok) setSaved(`Status diperbarui menjadi ${value}.`)
      else setError(result.error ?? 'Gagal memperbarui status.')
    })
  }

  return (
    <div className="adm-status">
      <div className="field">
        <label htmlFor={`status-${id}`}>Status</label>
        <FormSelect
          id={`status-${id}`}
          value={value}
          onChange={setValue}
          options={options}
          placeholder="Pilih status"
        />
      </div>
      <button
        type="button"
        className="mx-btn mx-btn--primary"
        disabled={pending || !dirty}
        onClick={submit}
      >
        {pending ? 'Menyimpan…' : 'Simpan Status'}
      </button>
      {saved && (
        <p className="adm-flash adm-flash--ok" role="status">
          {saved}
        </p>
      )}
      {error && (
        <p className="field__err" role="alert">
          <CircleAlert aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  )
}
