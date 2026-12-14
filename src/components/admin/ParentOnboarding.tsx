'use client'

import { useRef, useState } from 'react'
import { AlertDialog } from '@base-ui/react/alert-dialog'
import {
  Check,
  CircleAlert,
  Copy,
  KeyRound,
  MessageCircle,
  ShieldAlert,
  UserCheck,
} from 'lucide-react'
import { SubmitButton } from '@/components/submit-button'
import type { ParentOnboardingLinkState } from '@/lib/admin/actions'

export type OnboardingAction = (payload: FormData) => void

/* Admin-issued parent credentials. There is no email invite (Resend sender
   unverified): the action mints a single-use Supabase invite/recovery link
   and hands it to the admin for out-of-band delivery on a channel the
   school already verified. Two steps: the resolve submit shows exactly
   which account would be targeted; only the confirm submit (verified-
   recipient checkbox) mints the link. The generated URL is a bearer
   credential: shown once in a dialog, never stored, never logged. The
   prefilled wa.me handoff is safe because the link's GET never redeems —
   a platform preview fetch only renders the /auth/confirm interstitial. */
export function ParentOnboarding({
  registrationId,
  state,
  formAction,
  pending,
}: {
  registrationId: string
  state: ParentOnboardingLinkState
  formAction: OnboardingAction
  pending: boolean
}) {
  const [dismissedUrl, setDismissedUrl] = useState<string | null>(null)
  const [copied, setCopied] = useState<'url' | 'message' | null>(null)
  const urlRef = useRef<HTMLInputElement>(null)
  const msgRef = useRef<HTMLTextAreaElement>(null)

  const grant = state.grant
  const grantOpen = grant !== null && dismissedUrl !== grant.url

  async function copy(text: string, which: 'url' | 'message') {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      // Insecure-context fallback: select so the admin can Cmd+C.
      const el = which === 'url' ? urlRef.current : msgRef.current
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
    <div className="adm-onboard">
      <h3>Tautan Atur Kata Sandi</h3>
      <p className="adm-onboard__intro">
        Buat tautan satu-kali untuk orang tua mengaktifkan akun atau mengatur
        ulang kata sandi. Akun baru dibuat lewat undangan; akun yang sudah
        tertaut ke pendaftaran ini mendapat tautan pemulihan.
      </p>
      <form action={formAction} className="adm-parents__form">
        <input type="hidden" name="intent" value="resolve" />
        <input type="hidden" name="registrationId" value={registrationId} />
        <div className="field">
          <label htmlFor="onboard-email">Email akun orang tua</label>
          <input
            id="onboard-email"
            name="email"
            type="email"
            autoComplete="off"
            placeholder="email untuk tautan"
          />
        </div>
        <div className="field">
          <label htmlFor="onboard-uid">atau User ID (UUID)</label>
          <input
            id="onboard-uid"
            name="parentUserId"
            type="text"
            autoComplete="off"
            spellCheck={false}
            placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
          />
        </div>
        <SubmitButton
          pending={pending}
          pendingLabel="Memeriksa…"
          className="mx-btn mx-btn--primary"
        >
          <KeyRound aria-hidden="true" />
          Periksa akun
        </SubmitButton>
      </form>

      {state.error && !state.pending && (
        <p className="field__err" role="alert">
          <CircleAlert aria-hidden="true" />
          {state.error}
        </p>
      )}

      {state.pending && (
        <div className="adm-onboard__confirm">
          <p>
            Tautan <strong>{state.pending.kind === 'invite' ? 'undangan' : 'pemulihan'}</strong>{' '}
            akan dibuat untuk <strong>{state.pending.email}</strong>
            {state.pending.userId ? (
              <>
                {' '}
                (<span className="adm-mono">{state.pending.userId}</span>)
              </>
            ) : (
              <> — akun baru</>
            )}{' '}
            pada pendaftaran <span className="adm-mono">{state.pending.registrationNumber}</span>.
          </p>
          <form action={formAction} className="adm-parents__form">
            <input type="hidden" name="intent" value="confirm" />
            <input type="hidden" name="registrationId" value={registrationId} />
            {state.pending.userId ? (
              <input type="hidden" name="parentUserId" value={state.pending.userId} />
            ) : (
              <input type="hidden" name="email" value={state.pending.email} />
            )}
            <label className="adm-onboard__verify">
              <input type="checkbox" name="verified" required />
              <span>
                Saya sudah memverifikasi orang tua penerima lewat kanal resmi
                sekolah.
              </span>
            </label>
            {state.error && (
              <p className="field__err" role="alert">
                <CircleAlert aria-hidden="true" />
                {state.error}
              </p>
            )}
            <SubmitButton
              pending={pending}
              pendingLabel="Membuat tautan…"
              className="mx-btn mx-btn--primary"
            >
              <UserCheck aria-hidden="true" />
              Buat tautan atur kata sandi
            </SubmitButton>
          </form>
        </div>
      )}

      {grant && dismissedUrl === grant.url && (
        <p className="adm-parents__ok" role="status">
          Tautan untuk {grant.email ?? grant.userId} sudah dibuat dan hanya
          ditampilkan sekali — buat ulang bila hilang.
        </p>
      )}

      <AlertDialog.Root
        open={grantOpen}
        onOpenChange={(open) => {
          if (!open && grant) setDismissedUrl(grant.url)
        }}
      >
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="adm-dialog__backdrop adm-dialog__backdrop--glass" />
          <AlertDialog.Popup className="adm-dialog adm-dialog--glass adm-dialog--onboard">
            <AlertDialog.Title className="adm-dialog__title">
              Tautan atur kata sandi siap
            </AlertDialog.Title>
            <AlertDialog.Description className="adm-dialog__desc">
              Tautan {grant?.kind === 'invite' ? 'undangan' : 'pemulihan'}{' '}
              untuk <strong>{grant?.email ?? grant?.userId}</strong> dibuat.
              Kirim ke orang tua lewat WhatsApp atau salin manual — tautan
              hanya ditampilkan sekali.
            </AlertDialog.Description>
            {grant && (
              <div className="adm-onboard__grant adm-onboard__grant--flat">
                <div className="field">
                  <label htmlFor="onboard-link">Tautan atur kata sandi</label>
                  <div className="adm-onboard__copyrow">
                    <input
                      id="onboard-link"
                      ref={urlRef}
                      type="text"
                      readOnly
                      value={grant.url}
                      onFocus={(e) => e.target.select()}
                    />
                    <button
                      type="button"
                      className="mx-btn mx-btn--ghost adm-onboard__copy"
                      onClick={() => copy(grant.url, 'url')}
                    >
                      {copied === 'url' ? (
                        <Check aria-hidden="true" />
                      ) : (
                        <Copy aria-hidden="true" />
                      )}
                      {copied === 'url' ? 'Tersalin' : 'Salin'}
                    </button>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="onboard-msg">Pesan siap kirim untuk orang tua</label>
                  <div className="adm-onboard__copyrow">
                    <textarea
                      id="onboard-msg"
                      ref={msgRef}
                      readOnly
                      rows={4}
                      value={grant.message}
                      onFocus={(e) => e.target.select()}
                    />
                    <button
                      type="button"
                      className="mx-btn mx-btn--ghost adm-onboard__copy"
                      onClick={() => copy(grant.message, 'message')}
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
                <p className="adm-onboard__warn">
                  <ShieldAlert aria-hidden="true" />
                  Tautan ini setara kata sandi — kirim <strong>hanya ke orang
                  tua yang bersangkutan</strong> lewat kanal yang sudah
                  diverifikasi. Tautan sekali pakai dan kedaluwarsa; tidak
                  disimpan, buat ulang bila hilang. Jangan lupa{' '}
                  <strong>menautkan akun</strong> di atas setelah akun aktif.
                </p>
              </div>
            )}
            <div className="adm-dialog__actions">
              {grant?.waHref && (
                <a
                  className="adm-wa adm-wa--cta"
                  href={grant.waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle aria-hidden="true" />
                  <span>Kirim via WhatsApp</span>
                </a>
              )}
              <AlertDialog.Close className="mx-btn mx-btn--primary">
                Selesai
              </AlertDialog.Close>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </div>
  )
}
