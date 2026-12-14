'use client'

import { useState, useTransition } from 'react'
import { Checkbox } from '@base-ui/react/checkbox'
import { Check, CircleAlert, MessageCircle } from 'lucide-react'
import { FormSelect, type SelectOption } from '@/components/form-controls'
import { SubmitButton } from '@/components/submit-button'
import type { EmailOutcome, UpdateStatusState } from '@/lib/admin/actions'

type Action = (
  id: string,
  status: string,
  opts?: { notifyEmail?: boolean }
) => Promise<UpdateStatusState>

interface Notice {
  waHref: string | null
  emailOutcome: EmailOutcome
}

export function StatusForm({
  id,
  current,
  options,
  action,
  emailPossible,
}: {
  id: string
  current: string
  options: SelectOption[]
  action: Action
  /* Server-computed: Resend configured AND the record has a parent email.
     The checkbox only renders when a send could actually happen. */
  emailPossible: boolean
}) {
  const [value, setValue] = useState(current)
  const [sendEmail, setSendEmail] = useState(emailPossible)
  const [saved, setSaved] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const dirty = value !== current

  const submit = () => {
    setSaved(null)
    setNotice(null)
    setError(null)
    startTransition(async () => {
      const result = await action(id, value, { notifyEmail: sendEmail })
      if (result.ok) {
        const label = options.find((o) => o.value === value)?.label ?? value
        setSaved(`Status diperbarui menjadi ${label}.`)
        setNotice({ waHref: result.waHref, emailOutcome: result.emailOutcome })
      } else {
        setError(result.error ?? 'Gagal memperbarui status.')
      }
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
      {emailPossible && (
        <label className="adm-check">
          <Checkbox.Root
            className="adm-check__box"
            checked={sendEmail}
            onCheckedChange={(checked) => setSendEmail(checked === true)}
            aria-label="Kirim email ke orang tua"
          >
            <Checkbox.Indicator className="adm-check__mark">
              <Check aria-hidden="true" />
            </Checkbox.Indicator>
          </Checkbox.Root>
          <span>Kirim email ke orang tua</span>
        </label>
      )}
      <SubmitButton
        type="button"
        pending={pending}
        pendingLabel="Menyimpan…"
        className="mx-btn mx-btn--primary"
        disabled={!dirty}
        onClick={submit}
      >
        Simpan Status
      </SubmitButton>
      {saved && (
        <p className="adm-flash adm-flash--ok" role="status">
          {saved}
        </p>
      )}
      {notice?.emailOutcome === 'sent' && (
        <p className="adm-flash adm-flash--ok" role="status">
          Email terkirim ke orang tua.
        </p>
      )}
      {notice?.emailOutcome === 'skipped' && (
        <p className="adm-flash" role="status">
          Email tidak terkirim — layanan email belum dikonfigurasi.
        </p>
      )}
      {notice?.emailOutcome === 'failed' && (
        <p className="field__err" role="alert">
          <CircleAlert aria-hidden="true" />
          Email gagal terkirim — gunakan WhatsApp di bawah.
        </p>
      )}
      {notice?.waHref && (
        <a
          className="adm-wa adm-wa--cta"
          href={notice.waHref}
          target="_blank"
          rel="noopener noreferrer"
        >
          <MessageCircle aria-hidden="true" />
          <span>Kabari orang tua via WhatsApp</span>
        </a>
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
