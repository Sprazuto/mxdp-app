'use client'

import { useId, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { NavLink as Link } from '@/components/nav-link'
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Info,
  Send,
} from 'lucide-react'
import { contactFormSchema } from '@/lib/validations/contact'
import { ppdbRegistrationSchema } from '@/lib/validations/ppdb'
import { whatsappHref } from '@/lib/site'
import type { SiteInfo } from '@/lib/site'
import { DatePicker, FormSelect, todayIso } from '@/components/form-controls'
import { SubmitButton } from '@/components/submit-button'
import { TurnstileWidget } from '@/components/turnstile-widget'
import type { TurnstileWidgetHandle } from '@/components/turnstile-widget'
import type { Program } from '@/types'

/* Only the two fields the program select needs — the client bundle must
   never receive internal doc fields (_id, provenance, …). */
export type ProgramOption = Pick<Program, 'title' | 'ageGroup'>

/* Turnstile sitekey is inlined at build time. When it is unset the widget
   is not rendered; the API still enforces verification server-side, so a
   non-demo deploy without the key fails closed (503), never open. */
const TURNSTILE_SITEKEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY

type Status = 'idle' | 'submitting' | 'success' | 'error' | 'demo'
type FieldErrors = Record<string, string>

function firstError(error: { issues: { path: PropertyKey[]; message: string }[] }): FieldErrors {
  const out: FieldErrors = {}
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? '')
    if (key && !out[key]) out[key] = issue.message
  }
  return out
}

function flattenServerErrors(raw: unknown): FieldErrors {
  const out: FieldErrors = {}
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (Array.isArray(v) && typeof v[0] === 'string') out[k] = v[0]
    }
  }
  return out
}

function Field({
  id,
  label,
  error,
  optional,
  children,
}: {
  id: string
  label: string
  error?: string
  optional?: boolean
  children: ReactNode
}) {
  return (
    <div className="field">
      <label htmlFor={id}>
        {label} {optional ? <span className="opt">(opsional)</span> : null}
      </label>
      {children}
      {error ? (
        <p className="field__err" id={`${id}-err`} role="alert">
          <AlertCircle aria-hidden="true" />
          {error}
        </p>
      ) : null}
    </div>
  )
}

function inputProps(id: string, error?: string) {
  return {
    id,
    'aria-invalid': Boolean(error) || undefined,
    'aria-describedby': error ? `${id}-err` : undefined,
  } as const
}

function SuccessPanel({
  title,
  body,
  regNo,
  onReset,
}: {
  title: string
  body: string
  regNo?: string
  onReset: () => void
}) {
  return (
    <div className="form-state form-state--ok" role="status" tabIndex={-1}>
      <span className="form-state__icon">
        <CheckCircle2 aria-hidden="true" />
      </span>
      <h3>{title}</h3>
      {regNo ? <span className="reg-no">{regNo}</span> : null}
      <p>{body}</p>
      {regNo ? (
        <Link href="/pendaftaran/status" className="mx-link">
          Cek status pendaftaran &amp; unggah dokumen
          <ArrowRight aria-hidden="true" />
        </Link>
      ) : null}
      <button type="button" className="mx-btn mx-btn--ghost" onClick={onReset}>
        Kirim formulir lain
      </button>
    </div>
  )
}

export function DemoPanel({ onReset }: { onReset: () => void }) {
  return (
    <div className="form-state form-state--ok" role="status" tabIndex={-1}>
      <span className="form-state__icon">
        <Info aria-hidden="true" />
      </span>
      <h3>Formulir masih versi demo</h3>
      <p>Isian Anda sudah lengkap, tetapi belum dikirim atau disimpan. Formulir akan aktif segera.</p>
      <button type="button" className="mx-btn mx-btn--ghost" onClick={onReset}>
        Kembali ke formulir
      </button>
    </div>
  )
}

function ErrorPanel({ message, onRetry, site }: { message: string; onRetry: () => void; site: SiteInfo }) {
  const wa = whatsappHref(site, `Halo ${site.name}, saya ingin bertanya tentang pendaftaran.`)
  return (
    <div className="form-state form-state--err" role="alert">
      <span className="form-state__icon">
        <AlertCircle aria-hidden="true" />
      </span>
      <h3>Pengiriman belum berhasil</h3>
      <p>{message}</p>
      {wa ? (
        <p>
          Anda juga bisa menghubungi kami langsung lewat{' '}
          <a href={wa} target="_blank" rel="noopener noreferrer">
            WhatsApp
          </a>
          .
        </p>
      ) : null}
      <button type="button" className="mx-btn mx-btn--ghost" onClick={onRetry}>
        Coba kirim lagi
      </button>
    </div>
  )
}

/* ================================================================ VISIT == */
const AGE_OPTIONS = [1, 2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: `${n} tahun` }))

const visitInitial = {
  parentName: '',
  childName: '',
  childAge: '',
  whatsapp: '',
  email: '',
  preferredDate: '',
  notes: '',
  website: '',
}
type VisitValues = typeof visitInitial

function VisitForm({ site }: { site: SiteInfo }) {
  const uid = useId()
  const [values, setValues] = useState<VisitValues>(visitInitial)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [status, setStatus] = useState<Status>('idle')
  const [serverMsg, setServerMsg] = useState('')
  const captchaRef = useRef<TurnstileWidgetHandle>(null)
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const captchaRequired = !site.demoForms && Boolean(TURNSTILE_SITEKEY)

  const set = (k: keyof VisitValues) => (e: { target: { value: string } }) =>
    setValues((v) => ({ ...v, [k]: e.target.value }))
  const setVal = (k: keyof VisitValues) => (value: string) => setValues((v) => ({ ...v, [k]: value }))

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (status === 'submitting') return
    const parsed = contactFormSchema.safeParse(values)
    if (!parsed.success) {
      setErrors(firstError(parsed.error))
      return
    }
    setErrors({})
    if (site.demoForms) {
      setStatus('demo')
      return
    }
    if (captchaRequired && !captchaToken) {
      setServerMsg('Verifikasi keamanan belum selesai. Tunggu sebentar lalu kirim ulang.')
      setStatus('error')
      return
    }
    setStatus('submitting')
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...parsed.data,
          website: values.website,
          'cf-turnstile-response': captchaToken ?? '',
        }),
      })
      const body = (await res.json().catch(() => ({}))) as {
        message?: string
        errors?: unknown
        success?: boolean
      }
      if (!res.ok || !body.success) {
        // The token is single-use — any completed attempt needs a fresh one.
        captchaRef.current?.reset()
        setErrors(flattenServerErrors(body.errors))
        setServerMsg(body.message || 'Terjadi kesalahan. Silakan coba lagi.')
        setStatus('error')
        return
      }
      setStatus('success')
    } catch {
      captchaRef.current?.reset()
      setServerMsg('Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.')
      setStatus('error')
    }
  }

  if (status === 'success') {
    return (
      <SuccessPanel
        title="Permintaan kunjungan terkirim"
        body={`Terima kasih, ${values.parentName}. Tim kami akan menghubungi Anda via WhatsApp dalam 1×24 jam untuk mengonfirmasi jadwal kunjungan ${values.childName}.`}
        onReset={() => {
          setValues(visitInitial)
          setStatus('idle')
        }}
      />
    )
  }
  if (status === 'demo') {
    return <DemoPanel onReset={() => setStatus('idle')} />
  }
  if (status === 'error') {
    return <ErrorPanel message={serverMsg} onRetry={() => setStatus('idle')} site={site} />
  }

  const fid = (k: string) => `visit-${k}-${uid}`
  return (
    <form onSubmit={onSubmit} noValidate>
      <div className="field-row">
        <Field id={fid('parentName')} label="Nama Orang Tua" error={errors.parentName}>
          <input
            {...inputProps(fid('parentName'), errors.parentName)}
            type="text"
            autoComplete="name"
            value={values.parentName}
            onChange={set('parentName')}
            placeholder="Nama lengkap Anda"
          />
        </Field>
        <Field id={fid('whatsapp')} label="Nomor WhatsApp" error={errors.whatsapp}>
          <input
            {...inputProps(fid('whatsapp'), errors.whatsapp)}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={values.whatsapp}
            onChange={set('whatsapp')}
            placeholder="08xx xxxx xxxx"
          />
        </Field>
      </div>
      <div className="field-row">
        <Field id={fid('childName')} label="Nama Anak" error={errors.childName}>
          <input
            {...inputProps(fid('childName'), errors.childName)}
            type="text"
            value={values.childName}
            onChange={set('childName')}
            placeholder="Nama panggilan si kecil"
          />
        </Field>
        <Field id={fid('childAge')} label="Usia Anak" error={errors.childAge}>
          <FormSelect
            id={fid('childAge')}
            invalid={Boolean(errors.childAge)}
            describedBy={errors.childAge ? `${fid('childAge')}-err` : undefined}
            value={values.childAge}
            onChange={setVal('childAge')}
            options={AGE_OPTIONS}
            placeholder="Pilih usia"
          />
        </Field>
      </div>
      <div className="field-row">
        <Field id={fid('preferredDate')} label="Tanggal Kunjungan" error={errors.preferredDate}>
          <DatePicker
            id={fid('preferredDate')}
            invalid={Boolean(errors.preferredDate)}
            describedBy={errors.preferredDate ? `${fid('preferredDate')}-err` : undefined}
            value={values.preferredDate}
            onChange={setVal('preferredDate')}
            placeholder="Pilih tanggal"
            min={todayIso()}
          />
        </Field>
        <Field id={fid('email')} label="Email" optional error={errors.email}>
          <input
            {...inputProps(fid('email'), errors.email)}
            type="email"
            autoComplete="email"
            value={values.email}
            onChange={set('email')}
            placeholder="anda@email.com"
          />
        </Field>
      </div>
      <Field id={fid('notes')} label="Catatan" optional error={errors.notes}>
        <textarea
          {...inputProps(fid('notes'), errors.notes)}
          rows={3}
          value={values.notes}
          onChange={set('notes')}
          placeholder="Pertanyaan atau kebutuhan khusus yang ingin disampaikan"
        />
      </Field>
      <div
        aria-hidden="true"
        style={{ position: 'absolute', left: '-9999px', width: '1px', height: '1px', overflow: 'hidden' }}
      >
        <label htmlFor={fid('website')}>Website</label>
        <input
          id={fid('website')}
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={values.website}
          onChange={set('website')}
        />
      </div>
      {captchaRequired && TURNSTILE_SITEKEY ? (
        <TurnstileWidget
          ref={captchaRef}
          sitekey={TURNSTILE_SITEKEY}
          action="contact"
          onToken={setCaptchaToken}
        />
      ) : null}
      <div className="form-foot">
        <SubmitButton
          pending={status === 'submitting'}
          pendingLabel="Mengirim…"
          className="mx-btn mx-btn--primary"
        >
          <Send aria-hidden="true" />
          Kirim Permintaan Kunjungan
        </SubmitButton>
        <p className="form-note">
          Data Anda hanya digunakan untuk menindaklanjuti permintaan kunjungan.
        </p>
      </div>
    </form>
  )
}

/* ================================================================= PPDB == */
const ppdbInitial = {
  parentName: '',
  parentPhone: '',
  parentEmail: '',
  childFullName: '',
  childNickname: '',
  childDob: '',
  gender: '',
  programApplied: '',
  notes: '',
  website: '',
}
type PpdbValues = typeof ppdbInitial

function PpdbForm({ programs, site }: { programs: ProgramOption[]; site: SiteInfo }) {
  const uid = useId()
  const [values, setValues] = useState<PpdbValues>(ppdbInitial)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [status, setStatus] = useState<Status>('idle')
  const [serverMsg, setServerMsg] = useState('')
  const [regNo, setRegNo] = useState('')
  const captchaRef = useRef<TurnstileWidgetHandle>(null)
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const captchaRequired = !site.demoForms && Boolean(TURNSTILE_SITEKEY)

  const set = (k: keyof PpdbValues) => (e: { target: { value: string } }) =>
    setValues((v) => ({ ...v, [k]: e.target.value }))
  const setVal = (k: keyof PpdbValues) => (value: string) => setValues((v) => ({ ...v, [k]: value }))
  const today = todayIso()
  const thisYear = Number(today.slice(0, 4))

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (status === 'submitting') return
    const payload = {
      ...values,
      parentEmail: values.parentEmail || undefined,
      childNickname: values.childNickname || undefined,
      gender: values.gender === 'L' || values.gender === 'P' ? values.gender : undefined,
      notes: values.notes || undefined,
    }
    const parsed = ppdbRegistrationSchema.safeParse(payload)
    if (!parsed.success) {
      setErrors(firstError(parsed.error))
      return
    }
    setErrors({})
    if (site.demoForms) {
      setStatus('demo')
      return
    }
    if (captchaRequired && !captchaToken) {
      setServerMsg('Verifikasi keamanan belum selesai. Tunggu sebentar lalu kirim ulang.')
      setStatus('error')
      return
    }
    setStatus('submitting')
    try {
      const res = await fetch('/api/ppdb', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...parsed.data,
          website: values.website,
          'cf-turnstile-response': captchaToken ?? '',
        }),
      })
      const body = (await res.json().catch(() => ({}))) as {
        message?: string
        errors?: unknown
        success?: boolean
        registrationNumber?: string
      }
      if (!res.ok || !body.success) {
        // The token is single-use — any completed attempt needs a fresh one.
        captchaRef.current?.reset()
        setErrors(flattenServerErrors(body.errors))
        setServerMsg(body.message || 'Terjadi kesalahan. Silakan coba lagi.')
        setStatus('error')
        return
      }
      setRegNo(body.registrationNumber || '')
      setStatus('success')
    } catch {
      captchaRef.current?.reset()
      setServerMsg('Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.')
      setStatus('error')
    }
  }

  if (status === 'success') {
    return (
      <SuccessPanel
        title="Pendaftaran PPDB diterima"
        regNo={regNo}
        body={`Simpan nomor registrasi ini. Tim kami akan menghubungi ${values.parentName} via WhatsApp dalam 1×24 jam untuk langkah verifikasi berikutnya.`}
        onReset={() => {
          setValues(ppdbInitial)
          setRegNo('')
          setStatus('idle')
        }}
      />
    )
  }
  if (status === 'demo') {
    return <DemoPanel onReset={() => setStatus('idle')} />
  }
  if (status === 'error') {
    return <ErrorPanel message={serverMsg} onRetry={() => setStatus('idle')} site={site} />
  }

  const fid = (k: string) => `ppdb-${k}-${uid}`
  return (
    <form onSubmit={onSubmit} noValidate>
      <div className="field-row">
        <Field id={fid('parentName')} label="Nama Orang Tua" error={errors.parentName}>
          <input
            {...inputProps(fid('parentName'), errors.parentName)}
            type="text"
            autoComplete="name"
            value={values.parentName}
            onChange={set('parentName')}
            placeholder="Nama lengkap Anda"
          />
        </Field>
        <Field id={fid('parentPhone')} label="Nomor WhatsApp" error={errors.parentPhone}>
          <input
            {...inputProps(fid('parentPhone'), errors.parentPhone)}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={values.parentPhone}
            onChange={set('parentPhone')}
            placeholder="08xx xxxx xxxx"
          />
        </Field>
      </div>
      <Field id={fid('parentEmail')} label="Email" optional error={errors.parentEmail}>
        <input
          {...inputProps(fid('parentEmail'), errors.parentEmail)}
          type="email"
          autoComplete="email"
          value={values.parentEmail}
          onChange={set('parentEmail')}
          placeholder="anda@email.com"
        />
      </Field>
      <div className="field-row">
        <Field id={fid('childFullName')} label="Nama Lengkap Anak" error={errors.childFullName}>
          <input
            {...inputProps(fid('childFullName'), errors.childFullName)}
            type="text"
            value={values.childFullName}
            onChange={set('childFullName')}
            placeholder="Sesuai akta kelahiran"
          />
        </Field>
        <Field id={fid('childNickname')} label="Nama Panggilan" optional error={errors.childNickname}>
          <input
            {...inputProps(fid('childNickname'), errors.childNickname)}
            type="text"
            value={values.childNickname}
            onChange={set('childNickname')}
            placeholder="Panggilan sehari-hari"
          />
        </Field>
      </div>
      <div className="field-row">
        <Field id={fid('childDob')} label="Tanggal Lahir Anak" error={errors.childDob}>
          <DatePicker
            id={fid('childDob')}
            invalid={Boolean(errors.childDob)}
            describedBy={errors.childDob ? `${fid('childDob')}-err` : undefined}
            value={values.childDob}
            onChange={setVal('childDob')}
            placeholder="Pilih tanggal lahir"
            min={`${thisYear - 10}-01-01`}
            max={today}
            initialView={`${thisYear - 4}${today.slice(4)}`}
          />
        </Field>
        <Field id={fid('programApplied')} label="Program yang Dituju" error={errors.programApplied}>
          <FormSelect
            id={fid('programApplied')}
            invalid={Boolean(errors.programApplied)}
            describedBy={errors.programApplied ? `${fid('programApplied')}-err` : undefined}
            value={values.programApplied}
            onChange={setVal('programApplied')}
            options={programs.map((p) => ({ value: p.title, label: `${p.title} (${p.ageGroup})` }))}
            placeholder="Pilih program"
          />
        </Field>
      </div>
      <div className="field">
        <label id={`${fid('gender')}-label`}>Jenis Kelamin Anak</label>
        <div className="radio-row" role="radiogroup" aria-labelledby={`${fid('gender')}-label`}>
          {(
            [
              ['L', 'Laki-laki'],
              ['P', 'Perempuan'],
            ] as const
          ).map(([val, label]) => (
            <label key={val} className="radio-pill">
              <input
                type="radio"
                name={`${uid}-gender`}
                value={val}
                checked={values.gender === val}
                onChange={set('gender')}
              />
              {label}
            </label>
          ))}
        </div>
        {errors.gender ? (
          <p className="field__err" role="alert">
            <AlertCircle aria-hidden="true" />
            {errors.gender}
          </p>
        ) : null}
      </div>
      <Field id={fid('notes')} label="Catatan" optional error={errors.notes}>
        <textarea
          {...inputProps(fid('notes'), errors.notes)}
          rows={3}
          value={values.notes}
          onChange={set('notes')}
          placeholder="Informasi tambahan tentang anak atau pertanyaan Anda"
        />
      </Field>
      <div
        aria-hidden="true"
        style={{ position: 'absolute', left: '-9999px', width: '1px', height: '1px', overflow: 'hidden' }}
      >
        <label htmlFor={fid('website')}>Website</label>
        <input
          id={fid('website')}
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={values.website}
          onChange={set('website')}
        />
      </div>
      {captchaRequired && TURNSTILE_SITEKEY ? (
        <TurnstileWidget
          ref={captchaRef}
          sitekey={TURNSTILE_SITEKEY}
          action="ppdb"
          onToken={setCaptchaToken}
        />
      ) : null}
      <div className="form-foot">
        <SubmitButton
          pending={status === 'submitting'}
          pendingLabel="Mengirim…"
          className="mx-btn mx-btn--primary"
        >
          <Send aria-hidden="true" />
          Kirim Pendaftaran PPDB
        </SubmitButton>
        <p className="form-note">
          Setelah terkirim, Anda akan menerima nomor registrasi untuk proses
          verifikasi.
        </p>
      </div>
    </form>
  )
}

/* ================================================================ SHELL == */
export function AdmissionForms({ programs, site }: { programs: ProgramOption[]; site: SiteInfo }) {
  const [tab, setTab] = useState<'visit' | 'ppdb'>('visit')
  const uid = useId()

  return (
    <div className="form-card" id="kunjung">
      <div className="form-tabs" role="tablist" aria-label="Jenis formulir">
        <button
          type="button"
          role="tab"
          id={`${uid}-tab-visit`}
          aria-selected={tab === 'visit'}
          aria-controls={`${uid}-panel`}
          onClick={() => setTab('visit')}
        >
          <CalendarDays aria-hidden="true" />
          Jadwalkan Kunjungan
        </button>
        <button
          type="button"
          role="tab"
          id={`${uid}-tab-ppdb`}
          aria-selected={tab === 'ppdb'}
          aria-controls={`${uid}-panel`}
          onClick={() => setTab('ppdb')}
        >
          Formulir PPDB
        </button>
      </div>
      <div role="tabpanel" id={`${uid}-panel`} aria-labelledby={tab === 'visit' ? `${uid}-tab-visit` : `${uid}-tab-ppdb`}>
        {tab === 'visit' ? <VisitForm site={site} /> : <PpdbForm programs={programs} site={site} />}
      </div>
    </div>
  )
}
