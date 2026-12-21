'use client'

import { useActionState, useRef, useState } from 'react'
import {
  Check,
  CircleAlert,
  Copy,
  KeySquare,
  MessageCircle,
  ShieldAlert,
} from 'lucide-react'
import { SubmitButton } from '@/components/submit-button'
import { formatClaimCode } from '@/lib/claim'
import type { ClaimCodeActionState } from '@/lib/admin/claim-code-actions'
import type { ClaimCodeGrantView } from '@/types/claim'
import '../claim-code.css'

export type ClaimCodeAction = (
  prev: ClaimCodeActionState,
  formData: FormData
) => Promise<ClaimCodeActionState>

const initialState: ClaimCodeActionState = { ok: false, error: null, grant: null }

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

/* Staff-issued claim code panel — shared between /admin/registrations/[id]
   and /staf/siswa/[id] (each passes its own authorized action). The code
   is a bearer token for ONE registration link: it is shown here so staff
   can relay it over the school's verified WhatsApp channel, and minting a
   new code revokes the previous one.
   `active === undefined` means the read failed or migration 19 is not
   applied yet — the panel degrades to an honest note like ParentLinks. */
export function ClaimCodePanel({
  registrationId,
  active,
  action,
}: {
  registrationId: string
  active: ClaimCodeGrantView | null | undefined
  action: ClaimCodeAction
}) {
  const [state, formAction, pending] = useActionState(action, initialState)
  const [copied, setCopied] = useState<'code' | 'message' | null>(null)
  const codeRef = useRef<HTMLInputElement>(null)
  const msgRef = useRef<HTMLTextAreaElement>(null)

  if (active === undefined) {
    return (
      <section className="mx-card adm-docs adm-claim" aria-labelledby="adm-claim-title">
        <h2 id="adm-claim-title">Kode Klaim Orang Tua</h2>
        <p className="adm-docs__empty">
          Kode klaim belum tersedia — migrasi
          19_registration_claim_codes.sql belum diterapkan.
        </p>
      </section>
    )
  }

  const shown = state.grant ?? active

  async function copy(text: string, which: 'code' | 'message') {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const el = which === 'code' ? codeRef.current : msgRef.current
      el?.select()
      return
    }
    setCopied(which)
    window.setTimeout(
      () => setCopied((current) => (current === which ? null : current)),
      2000
    )
  }

  return (
    <section className="mx-card adm-docs adm-claim" aria-labelledby="adm-claim-title">
      <h2 id="adm-claim-title">Kode Klaim Orang Tua</h2>
      <p className="adm-onboard__intro">
        Buat kode sekali pakai agar orang tua dapat menautkan pendaftaran
        ini ke akun portalnya sendiri lewat dasbor. Kirim hanya lewat kanal
        resmi sekolah — kode setara kunci tautan.
      </p>

      {shown ? (
        <div className="adm-claim__grant">
          <div className="field">
            <label htmlFor="claim-code-view">Kode klaim aktif</label>
            <div className="adm-onboard__copyrow">
              <input
                id="claim-code-view"
                ref={codeRef}
                type="text"
                readOnly
                className="adm-mono adm-claim__code"
                value={formatClaimCode(shown.code)}
                onFocus={(e) => e.target.select()}
              />
              <button
                type="button"
                className="mx-btn mx-btn--ghost adm-onboard__copy"
                onClick={() => copy(formatClaimCode(shown.code), 'code')}
              >
                {copied === 'code' ? (
                  <Check aria-hidden="true" />
                ) : (
                  <Copy aria-hidden="true" />
                )}
                {copied === 'code' ? 'Tersalin' : 'Salin'}
              </button>
            </div>
            <p className="form-note">
              Berlaku sampai {fmtDateTime(shown.expiresAt)} · sekali pakai.
            </p>
          </div>
          <div className="field">
            <label htmlFor="claim-code-msg">Pesan siap kirim untuk orang tua</label>
            <div className="adm-onboard__copyrow">
              <textarea
                id="claim-code-msg"
                ref={msgRef}
                readOnly
                rows={6}
                value={shown.message}
                onFocus={(e) => e.target.select()}
              />
              <button
                type="button"
                className="mx-btn mx-btn--ghost adm-onboard__copy"
                onClick={() => copy(shown.message, 'message')}
              >
                {copied === 'message' ? (
                  <Check aria-hidden="true" />
                ) : (
                  <Copy aria-hidden="true" />
                )}
                {copied === 'message' ? 'Tersalin' : 'Salin'}
              </button>
            </div>
          </div>
          {shown.waHref && (
            <a
              className="adm-wa adm-wa--cta"
              href={shown.waHref}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle aria-hidden="true" />
              <span>Kirim kode via WhatsApp</span>
            </a>
          )}
          <p className="adm-onboard__warn">
            <ShieldAlert aria-hidden="true" />
            Kode ini setara kunci tautan — kirim <strong>hanya ke orang tua
            yang bersangkutan</strong>. Membuat kode baru membatalkan kode
            lama yang belum dipakai.
          </p>
        </div>
      ) : (
        <p className="adm-docs__empty">
          Belum ada kode klaim aktif untuk pendaftaran ini.
        </p>
      )}

      <form action={formAction} className="adm-parents__form">
        <input type="hidden" name="registrationId" value={registrationId} />
        <SubmitButton
          pending={pending}
          pendingLabel="Membuat kode…"
          className="mx-btn mx-btn--primary"
        >
          <KeySquare aria-hidden="true" />
          {shown ? 'Buat ulang kode klaim' : 'Buat kode klaim'}
        </SubmitButton>
      </form>

      {state.error && (
        <p className="field__err" role="alert">
          <CircleAlert aria-hidden="true" />
          {state.error}
        </p>
      )}
    </section>
  )
}
