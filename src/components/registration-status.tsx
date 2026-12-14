'use client'

import { NavLink as Link } from '@/components/nav-link'
import { useId, useRef, useState } from 'react'
import type { DragEvent, FormEvent, KeyboardEvent, ReactNode } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  Search,
} from 'lucide-react'
import { DemoPanel } from '@/components/admission-forms'
import { FormSelect } from '@/components/form-controls'
import { SubmitButton } from '@/components/submit-button'
import type { SiteInfo } from '@/lib/site'
import {
  DOCUMENT_KIND_LABELS,
  MAX_DOCUMENT_SIZE_BYTES,
  registrationStatusCopy,
} from '@/lib/registration-documents'
import { DOCUMENT_KINDS, DOCUMENT_MIME_TYPES } from '@/types/registration-documents'
import type {
  DocumentMimeType,
  RegistrationStatusDocument,
  RegistrationStatusView,
} from '@/types/registration-documents'
import type { RegistrationStatus } from '@/types/admin'

const KIND_OPTIONS = DOCUMENT_KINDS.map((kind) => ({
  value: kind,
  label: DOCUMENT_KIND_LABELS[kind],
}))

const STATUS_TONE: Record<RegistrationStatus, string> = {
  PENDING: 'mx-chip--peach',
  VERIFIED: 'mx-chip--sky',
  ACCEPTED: 'mx-chip--mint',
  REJECTED: 'mx-chip--pink',
}

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string
  label: string
  error?: string
  children: ReactNode
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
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

type Credentials = { registrationNumber: string; phone: string }

export function RegistrationStatusCheck({ site }: { site: SiteInfo }) {
  const uid = useId()
  const [regNo, setRegNo] = useState('')
  const [phone, setPhone] = useState('')
  const [errors, setErrors] = useState<{ regNo?: string; phone?: string }>({})
  const [checking, setChecking] = useState(false)
  const [lookupError, setLookupError] = useState('')
  const [result, setResult] = useState<RegistrationStatusView | null>(null)
  const [credentials, setCredentials] = useState<Credentials | null>(null)

  const fid = (k: string) => `st-${k}-${uid}`

  async function onLookup(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const next: typeof errors = {}
    if (!regNo.trim()) next.regNo = 'Nomor registrasi wajib diisi'
    if (!phone.trim()) next.phone = 'Nomor WhatsApp wajib diisi'
    setErrors(next)
    setLookupError('')
    if (next.regNo || next.phone) return

    if (checking) return
    setChecking(true)
    try {
      const res = await fetch('/api/ppdb/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ registrationNumber: regNo.trim(), phone: phone.trim() }),
      })
      const body = (await res.json().catch(() => ({}))) as RegistrationStatusView & {
        message?: string
      }
      if (!res.ok) {
        setLookupError(body.message || 'Terjadi kesalahan. Silakan coba lagi.')
        return
      }
      setResult(body)
      setCredentials({ registrationNumber: regNo.trim(), phone: phone.trim() })
    } catch {
      setLookupError('Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.')
    } finally {
      setChecking(false)
    }
  }

  if (result && credentials) {
    return (
      <StatusResult
        site={site}
        result={result}
        credentials={credentials}
        onDocumentAdded={(doc) =>
          setResult((r) => (r ? { ...r, documents: [...r.documents, doc] } : r))
        }
        onReset={() => {
          setResult(null)
          setCredentials(null)
          setRegNo('')
          setPhone('')
        }}
      />
    )
  }

  return (
    <form onSubmit={onLookup} noValidate className="form-card status-lookup">
      <div className="field-row">
        <Field id={fid('reg')} label="Nomor Registrasi" error={errors.regNo}>
          <input
            id={fid('reg')}
            type="text"
            autoComplete="off"
            aria-invalid={Boolean(errors.regNo) || undefined}
            aria-describedby={errors.regNo ? `${fid('reg')}-err` : undefined}
            value={regNo}
            onChange={(e) => setRegNo(e.target.value)}
            placeholder="REG-2026-XXXXXX"
          />
        </Field>
        <Field id={fid('phone')} label="Nomor WhatsApp" error={errors.phone}>
          <input
            id={fid('phone')}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            aria-invalid={Boolean(errors.phone) || undefined}
            aria-describedby={errors.phone ? `${fid('phone')}-err` : undefined}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="08xx xxxx xxxx"
          />
        </Field>
      </div>
      {lookupError ? (
        <p className="field__err" role="alert">
          <AlertCircle aria-hidden="true" />
          {lookupError}
        </p>
      ) : null}
      <div className="form-foot">
        <SubmitButton
          pending={checking}
          pendingLabel="Memeriksa…"
          className="mx-btn mx-btn--primary"
        >
          <Search aria-hidden="true" />
          Cek Status Pendaftaran
        </SubmitButton>
        <p className="form-note">
          Nomor registrasi Anda tertera pada halaman konfirmasi pendaftaran dan
          pesan WhatsApp dari tim admisi.
        </p>
      </div>
      <p className="status-lookup__auth">
        Sudah punya akun? <Link href="/pendaftaran/masuk">Masuk</Link>
      </p>
    </form>
  )
}

function StatusResult({
  site,
  result,
  credentials,
  onDocumentAdded,
  onReset,
}: {
  site: SiteInfo
  result: RegistrationStatusView
  credentials: Credentials
  onDocumentAdded: (doc: RegistrationStatusDocument) => void
  onReset: () => void
}) {
  const uid = useId()
  const [kind, setKind] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [kindError, setKindError] = useState('')
  const [fileError, setFileError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [demo, setDemo] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const fid = (k: string) => `up-${k}-${uid}`
  const copy = registrationStatusCopy(result.status)
  const tone = STATUS_TONE[result.status] ?? 'mx-chip--lav'

  function acceptFile(candidate: File | undefined | null) {
    if (!candidate) return
    if (candidate.size === 0) {
      setFileError('Berkas kosong — pilih berkas lain.')
      return
    }
    if (candidate.size > MAX_DOCUMENT_SIZE_BYTES) {
      setFileError('Ukuran berkas melebihi batas maksimal 4 MB.')
      return
    }
    if (!DOCUMENT_MIME_TYPES.includes(candidate.type as DocumentMimeType)) {
      setFileError('Format berkas harus PDF, JPG, PNG, atau WebP.')
      return
    }
    setFileError('')
    setFile(candidate)
  }

  function openFilePicker() {
    inputRef.current?.click()
  }

  function onZoneKey(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      openFilePicker()
    }
  }

  function onDrop(e: DragEvent<HTMLButtonElement>) {
    e.preventDefault()
    setDragOver(false)
    acceptFile(e.dataTransfer.files?.[0])
  }

  async function onUpload() {
    setKindError('')
    if (!kind) {
      setKindError('Pilih jenis dokumen terlebih dahulu.')
      return
    }
    if (!file) {
      setFileError('Pilih berkas yang ingin diunggah.')
      return
    }
    if (site.demoForms) {
      setDemo(true)
      return
    }
    if (uploading) return
    setUploading(true)
    const form = new FormData()
    form.set('registrationNumber', credentials.registrationNumber)
    form.set('phone', credentials.phone)
    form.set('kind', kind)
    form.set('file', file)
    try {
      const res = await fetch('/api/ppdb/documents', { method: 'POST', body: form })
      const body = (await res.json().catch(() => ({}))) as {
        message?: string
        success?: boolean
        document?: RegistrationStatusDocument
      }
      if (!res.ok || !body.success || !body.document) {
        setFileError(body.message || 'Unggah gagal. Silakan coba lagi.')
        return
      }
      onDocumentAdded(body.document)
      setFile(null)
      setKind('')
    } catch {
      setFileError('Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.')
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="status-result">
      <div className="form-card status-card">
        <div className="status-card__head">
          <span className={`mx-chip ${tone}`}>{copy.label}</span>
        </div>
        <p className="status-card__explain">{copy.explanation}</p>
        <dl className="status-facts">
          <div>
            <dt>Nomor Registrasi</dt>
            <dd>
              <span className="reg-no">{result.registrationNumber}</span>
            </dd>
          </div>
          <div>
            <dt>Nama Anak</dt>
            <dd>{result.childName}</dd>
          </div>
          <div>
            <dt>Program</dt>
            <dd>{result.program}</dd>
          </div>
          <div>
            <dt>Tanggal Daftar</dt>
            <dd>{fmtDate(result.createdAt)}</dd>
          </div>
        </dl>
        <button type="button" className="mx-link status-card__reset" onClick={onReset}>
          Periksa nomor registrasi lain
        </button>
      </div>

      <div className="form-card status-docs">
        <h3 className="status-docs__title">
          <CheckCircle2 aria-hidden="true" />
          Dokumen Persyaratan
        </h3>
        {result.documents.length ? (
          <ul className="doc-list">
            {result.documents.map((doc) => (
              <li key={`${doc.kind}-${doc.createdAt}`}>
                <span className="doc-list__kind">
                  {DOCUMENT_KIND_LABELS[doc.kind] ?? doc.kind}
                </span>
                <span className="doc-list__date">{fmtDate(doc.createdAt)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="status-docs__empty">Belum ada dokumen yang diunggah.</p>
        )}

        {demo ? (
          <DemoPanel onReset={() => setDemo(false)} />
        ) : (
          <div className="status-docs__upload">
            <Field id={fid('kind')} label="Jenis Dokumen" error={kindError}>
              <FormSelect
                id={fid('kind')}
                invalid={Boolean(kindError)}
                describedBy={kindError ? `${fid('kind')}-err` : undefined}
                value={kind}
                onChange={setKind}
                options={KIND_OPTIONS}
                placeholder="Pilih jenis dokumen"
              />
            </Field>
            <div className="field">
              <span id={fid('file-label')} className="dropzone__label">
                Berkas Dokumen
              </span>
              <button
                type="button"
                id={fid('file')}
                className={`dropzone${dragOver ? ' dropzone--active' : ''}${fileError ? ' dropzone--invalid' : ''}`}
                aria-labelledby={`${fid('file-label')} ${fid('file-main')}`}
                aria-describedby={fileError ? `${fid('file')}-err` : fid('file-hint')}
                onClick={openFilePicker}
                onKeyDown={onZoneKey}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragOver(true)
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={onDrop}
              >
                <FileUp aria-hidden="true" />
                <span className="dropzone__main" id={fid('file-main')}>
                  {file
                    ? `${file.name} · ${(file.size / 1024).toFixed(0)} KB`
                    : 'Tarik & letakkan berkas di sini, atau klik untuk memilih'}
                </span>
                <span className="dropzone__hint" id={fid('file-hint')}>
                  PDF, JPG, PNG, atau WebP · maks. 4 MB
                </span>
              </button>
              <input
                ref={inputRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                hidden
                tabIndex={-1}
                aria-hidden="true"
                onChange={(e) => acceptFile(e.target.files?.[0])}
              />
              {fileError ? (
                <p className="field__err" id={`${fid('file')}-err`} role="alert">
                  <AlertCircle aria-hidden="true" />
                  {fileError}
                </p>
              ) : null}
            </div>
            <div className="form-foot">
              <SubmitButton
                type="button"
                pending={uploading}
                pendingLabel="Mengunggah…"
                className="mx-btn mx-btn--primary"
                onClick={onUpload}
              >
                <FileUp aria-hidden="true" />
                Unggah Dokumen
              </SubmitButton>
              <p className="form-note">
                Dokumen tersimpan privat dan hanya dapat dilihat tim admisi.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
