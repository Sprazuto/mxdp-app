'use client'

import { useId, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { DragEvent, KeyboardEvent } from 'react'
import { CircleAlert, FileUp, Send } from 'lucide-react'
import {
  MAX_PROOF_SIZE_BYTES,
  SUBMISSION_NOTE_MAX,
} from '@/lib/billing/submission-core'
import { SubmitButton } from '@/components/submit-button'

const PROOF_ACCEPT = '.jpg,.jpeg,.png,.webp'
const PROOF_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/* "Konfirmasi Sudah Bayar" — the parent's side of the OFFLINE payment
   review: a proof photo + optional note posted to
   /api/dasbor/payment-confirmations (a route handler — files cannot ride
   the 1 MB server-action limit). The server re-checks the session, the
   invoice's SENT + linked-registration ownership, and the file's magic
   bytes; RLS on payment_submissions is the final gate. */
export function PaymentConfirmationForm({ invoiceId }: { invoiceId: string }) {
  const router = useRouter()
  const uid = useId()
  const [note, setNote] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState('')
  const [formError, setFormError] = useState('')
  const [done, setDone] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const fid = (k: string) => `payconf-${k}-${uid}`

  function acceptFile(candidate: File | undefined | null) {
    if (!candidate) return
    if (candidate.size === 0) {
      setFileError('Berkas kosong — pilih berkas lain.')
      return
    }
    if (candidate.size > MAX_PROOF_SIZE_BYTES) {
      setFileError('Ukuran foto melebihi batas maksimal 4 MB.')
      return
    }
    if (!PROOF_TYPES.includes(candidate.type)) {
      setFileError('Format bukti harus JPG, PNG, atau WebP.')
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

  async function onSubmit() {
    setFormError('')
    if (!file) {
      setFileError('Unggah foto bukti pembayaran terlebih dahulu.')
      return
    }
    if (uploading) return
    setUploading(true)
    const form = new FormData()
    form.set('invoiceId', invoiceId)
    form.set('note', note)
    form.set('file', file)
    try {
      const res = await fetch('/api/dasbor/payment-confirmations', {
        method: 'POST',
        body: form,
      })
      const body = (await res.json().catch(() => ({}))) as {
        message?: string
        success?: boolean
      }
      if (!res.ok || !body.success) {
        setFormError(body.message || 'Konfirmasi gagal dikirim. Silakan coba lagi.')
        return
      }
      setDone(true)
      setFile(null)
      setNote('')
      router.refresh()
    } catch {
      setFormError('Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.')
    } finally {
      setUploading(false)
    }
  }

  if (done) {
    return (
      <p className="adm-flash adm-flash--ok" role="status">
        Konfirmasi terkirim — staf sekolah akan memverifikasi bukti
        pembayaran Anda.
      </p>
    )
  }

  return (
    <div className="status-docs__upload">
      <div className="field">
        <label htmlFor={fid('note')}>
          Catatan <span className="opt">(opsional)</span>
        </label>
        <textarea
          id={fid('note')}
          rows={2}
          maxLength={SUBMISSION_NOTE_MAX}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Mis. transfer BCA a.n. Budi, 20 Des 2026"
        />
      </div>
      <div className="field">
        <span id={fid('file-label')} className="dropzone__label">
          Foto Bukti Pembayaran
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
              : 'Tarik & letakkan foto di sini, atau klik untuk memilih'}
          </span>
          <span className="dropzone__hint" id={fid('file-hint')}>
            JPG, PNG, atau WebP · maks. 4 MB
          </span>
        </button>
        <input
          ref={inputRef}
          type="file"
          accept={PROOF_ACCEPT}
          hidden
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => acceptFile(e.target.files?.[0])}
        />
        {fileError ? (
          <p className="field__err" id={`${fid('file')}-err`} role="alert">
            <CircleAlert aria-hidden="true" />
            {fileError}
          </p>
        ) : null}
      </div>
      <div className="form-foot">
        <SubmitButton
          type="button"
          pending={uploading}
          pendingLabel="Mengirim…"
          className="mx-btn mx-btn--primary"
          onClick={onSubmit}
        >
          <Send aria-hidden="true" />
          Konfirmasi Sudah Bayar
        </SubmitButton>
        <p className="form-note">
          Konfirmasi diverifikasi staf sekolah — status tagihan berubah
          menjadi Lunas setelah disetujui.
        </p>
      </div>
      {formError && (
        <p className="field__err" role="alert">
          <CircleAlert aria-hidden="true" />
          {formError}
        </p>
      )}
    </div>
  )
}
