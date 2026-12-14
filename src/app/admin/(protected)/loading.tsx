export default function AdminLoading() {
  return (
    <div className="adm-loading" role="status" aria-label="Memuat halaman admin">
      <span className="spin adm-loading__dot" aria-hidden="true" />
      <p>Memuat…</p>
    </div>
  )
}
