'use client'

import { useActionState } from 'react'
import { CircleAlert, KeyRound, ShieldAlert, UserCheck } from 'lucide-react'
import {
  parentOnboardingAction,
  type ParentOnboardingLinkState,
} from '@/lib/admin/actions'

const initialState: ParentOnboardingLinkState = {
  ok: false,
  error: null,
  pending: null,
  grant: null,
}

/* Admin-issued parent credentials. There is no email invite (Resend sender
   unverified): the action mints a single-use Supabase invite/recovery link
   and hands it to the admin for MANUAL out-of-band delivery on a channel
   the school already verified. Two steps: the resolve submit shows exactly
   which account would be targeted; only the confirm submit (verified-
   recipient checkbox) mints the link. The generated URL is a bearer
   credential: shown once here, never stored, never logged — and never
   embedded in a wa.me link, whose preview fetch would burn the token. */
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
        <button type="submit" className="mx-btn mx-btn--primary" disabled={pending}>
          <KeyRound aria-hidden="true" />
          {pending ? 'Memeriksa…' : 'Periksa akun'}
        </button>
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
            <button type="submit" className="mx-btn mx-btn--primary" disabled={pending}>
              <UserCheck aria-hidden="true" />
              {pending ? 'Membuat tautan…' : 'Buat tautan'}
            </button>
          </form>
        </div>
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
          <div className="field">
            <label htmlFor="onboard-msg">Pesan siap salin untuk orang tua</label>
            <textarea
              id="onboard-msg"
              readOnly
              rows={4}
              value={state.grant.message}
              onFocus={(e) => e.target.select()}
            />
          </div>
          <p className="adm-onboard__warn">
            <ShieldAlert aria-hidden="true" />
            Tautan ini setara kata sandi — salin dan kirim <strong>manual</strong>{' '}
            lewat kanal yang sudah diverifikasi ke orang tua yang bersangkutan
            (mis. chat WhatsApp langsung). Jangan tempel tautan ke formulir atau
            layanan pihak ketiga. Tautan sekali pakai dan kedaluwarsa; tautan
            tidak disimpan, buat ulang bila hilang. Jangan lupa{' '}
            <strong>menautkan akun</strong> di atas setelah akun aktif.
          </p>
        </div>
      )}
    </div>
  )
}
