'use client'

import { useActionState } from 'react'
import { CircleAlert, KeyRound, Link2, Unlink } from 'lucide-react'
import {
  parentLinkAction,
  parentOnboardingAction,
  type ParentLinkState,
  type ParentOnboardingLinkState,
} from '@/lib/admin/actions'
import { SubmitButton } from '@/components/submit-button'
import { ParentOnboarding } from './ParentOnboarding'
import type { LinkedParentView } from '@/types/parent'

const initialState: ParentLinkState = { ok: false, error: null, message: null }
const initialOnboardingState: ParentOnboardingLinkState = {
  ok: false,
  error: null,
  pending: null,
  grant: null,
}

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

/* Admin-controlled linking surface: a parent account gains portal access to
   this registration ONLY when an admin links it here. There is deliberately
   no parent-facing claim, invite or signup path. The onboarding action
   state lives here (not inside ParentOnboarding) so each linked-parent row
   can jump straight to its resolve step. */
export function ParentLinks({
  registrationId,
  links,
}: {
  registrationId: string
  links: LinkedParentView[] | null
}) {
  const [state, formAction, pending] = useActionState(parentLinkAction, initialState)
  const [onboard, onboardAction, onboardPending] = useActionState(
    parentOnboardingAction,
    initialOnboardingState
  )
  if (links === null) {
    return (
      <section className="mx-card adm-docs adm-parents" aria-labelledby="adm-parents-title">
        <h2 id="adm-parents-title">Akun Orang Tua</h2>
        <p className="adm-docs__empty">
          Tautan akun orang tua belum tersedia — migrasi
          07_parent_portal_ownership.sql belum diterapkan.
        </p>
      </section>
    )
  }
  return (
    <section className="mx-card adm-docs adm-parents" aria-labelledby="adm-parents-title">
      <h2 id="adm-parents-title">Akun Orang Tua</h2>
      {links.length === 0 ? (
        <p className="adm-docs__empty">
          Belum ada akun orang tua tertaut ke pendaftaran ini.
        </p>
      ) : (
        <ul className="adm-parents__list">
          {links.map((link) => (
            <li key={link.parentUserId}>
              <span className="adm-parents__email">
                {link.email ?? link.parentUserId}
              </span>
              <span className="adm-parents__date">
                tertaut {fmtDate(link.linkedAt)}
              </span>
              <form action={onboardAction}>
                <input type="hidden" name="intent" value="resolve" />
                <input type="hidden" name="registrationId" value={registrationId} />
                <input type="hidden" name="parentUserId" value={link.parentUserId} />
                <SubmitButton
                  pending={onboardPending}
                  className="mx-btn mx-btn--ghost adm-parents__pw"
                >
                  <KeyRound aria-hidden="true" /> Atur kata sandi
                </SubmitButton>
              </form>
              <form action={formAction}>
                <input type="hidden" name="intent" value="unlink" />
                <input type="hidden" name="registrationId" value={registrationId} />
                <input type="hidden" name="parentUserId" value={link.parentUserId} />
                <SubmitButton
                  pending={pending}
                  className="mx-btn mx-btn--ghost adm-parents__unlink"
                >
                  <Unlink aria-hidden="true" /> Lepas
                </SubmitButton>
              </form>
            </li>
          ))}
        </ul>
      )}

      <form action={formAction} className="adm-parents__form">
        <input type="hidden" name="intent" value="link" />
        <input type="hidden" name="registrationId" value={registrationId} />
        <div className="field">
          <label htmlFor="parent-link-email">Email akun orang tua</label>
          <input
            id="parent-link-email"
            name="email"
            type="email"
            autoComplete="off"
            placeholder="email akun di Supabase Auth"
          />
        </div>
        <div className="field">
          <label htmlFor="parent-link-uid">atau User ID (UUID)</label>
          <input
            id="parent-link-uid"
            name="parentUserId"
            type="text"
            autoComplete="off"
            spellCheck={false}
            placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
          />
        </div>
        <SubmitButton
          pending={pending}
          pendingLabel="Menautkan…"
          className="mx-btn mx-btn--primary"
        >
          <Link2 aria-hidden="true" />
          Tautkan akun
        </SubmitButton>
      </form>

      {state.error && (
        <p className="field__err" role="alert">
          <CircleAlert aria-hidden="true" />
          {state.error}
        </p>
      )}
      {state.message && (
        <p className="adm-parents__ok" role="status">
          {state.message}
        </p>
      )}
      <ParentOnboarding
        registrationId={registrationId}
        state={onboard}
        formAction={onboardAction}
        pending={onboardPending}
      />

      <p className="form-note adm-parents__note">
        Akun orang tua dibuat lewat tautan undangan di atas (atau manual di
        Supabase Auth) — pendaftaran akun publik nonaktif dan tidak ada email
        yang dikirim. Tautan akun ke pendaftaran tetap langkah terpisah yang
        Anda lakukan sendiri. Bila satu email dipakai lebih dari satu akun,
        tautkan lewat User ID (salin UUID di daftar Users).
      </p>
    </section>
  )
}
