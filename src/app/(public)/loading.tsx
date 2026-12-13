import { Sun } from '@/components/illustrations'

export default function Loading() {
  return (
    <div className="status-page" role="status" aria-label="Memuat halaman">
      <Sun style={{ width: '5rem', animation: 'spin 6s linear infinite' }} />
      <p>Memuat pagi yang cerah…</p>
    </div>
  )
}
