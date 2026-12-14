'use client'

import { useActionState } from 'react'
import { CircleAlert, KeyRound, MessageCircle, ShieldAlert } from 'lucide-react'
import {
  parentOnboardingAction,
  type ParentOnboardingLinkState,
} from '@/lib/admin/actions'

const initialState: ParentOnboardingLinkState = {
  ok: false,
  error: null,
  grant: null,
}

/* Admin-issued parent credentials. There is no email invite (Resend sender
   unverified): the action mints a single-use Supabase invite/recovery link
   and hands it to the admin for out-of-band delivery — the prefilled
   WhatsApp message goes to the registration's stored phone number, the
   channel the school verified at intake. The generated URL is a bearer
   credential: it is shown once here, never stored, never logged. */
export function ParentOnboarding({ registrationId }: { registrationId: string }) {
  const [state, formAction, pending] = useActionState(
    parentOnboardingAction,
    initialState
  )
  return (
    <div className="adm-onboard">
      <h3>Tautan Atur Kata Sandi</h3>
      <p className="adm-onboard__intro">
        Buat tautan satu-kali untuk orang tua mengaktifkan akun atau mengatur
        ulang kata sandi. Akun baru dibuat otomatis lewat undangan; akun yang
        sudah ada mendapat tautan pemulihan.
      </p>
      <form action={formAction} className="adm-parents__form">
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
        <button type="submit" className="mx-btn mx-btn--primary" disabled={pending}>
          <KeyRound aria-hidden="true" />
          {pending ? 'Membuat tautan…' : 'Buat tautan'}
        </button>
      </form>

      {state.error && (
        <p className="field__err" role="alert">
          <CircleAlert aria-hidden="true" />
          {state.error}
        </p>
      )}

      {state.grant && (
        <div className="adm-onboard__grant" role="status">
          <p className="adm-onboard__granted">
            Tautan {state.grant.kind === 'invite' ? 'undangan' : 'pemulihan'} untuk{' '}
            <strong>{state.grant.email ?? state.grant.userId}</strong> dibuat:
          </p>
          <div className="field">
            <label htmlFor="onboard-link">Tautan atur kata sandi</label>
            <input
              id="onboard-link"
              type="text"
              readOnly
              value={state.grant.url}
              onFocus={(e) => e.target.select()}
            />
          </div>
          {state.grant.waHref && (
            <a
              className="mx-btn mx-btn--light adm-onboard__wa"
              href={state.grant.waHref}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle aria-hidden="true" />
              Kirim via WhatsApp ke nomor pendaftar
            </a>
          )}
          <p className="adm-onboard__warn">
            <ShieldAlert aria-hidden="true" />
            Tautan ini setara kata sandi — kirim hanya lewat kanal yang sudah
            diverifikasi ke orang tua yang bersangkutan. Tautan sekali pakai
            dan kedaluwarsa; tautan tidak disimpan, buat ulang bila hilang.
            Jangan lupa <strong>menautkan akun</strong> di atas setelah akun
            aktif.
          </p>
        </div>
      )}
    </div>
  )
}
