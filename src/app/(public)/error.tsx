'use client'

import { Cloud } from '@/components/illustrations'

export default function Error({
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <div className="status-page">
      <Cloud style={{ width: '8rem' }} />
      <h1 className="sc-display">Ada awan kecil lewat.</h1>
      <p>
        Sesuatu tidak beres saat memuat halaman ini. Coba lagi — biasanya
        awannya cepat berlalu.
      </p>
      <button type="button" className="mx-btn mx-btn--primary" onClick={reset}>
        Coba Lagi
      </button>
    </div>
  )
}
