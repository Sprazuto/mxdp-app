/* Intentionally near-empty: the pastel top progress bar is the single
   loading language across the app, so the boundary only exists to keep the
   suspense split (old chrome stays, content swaps in on commit). */
export default function Loading() {
  return <div className="status-page" role="status" aria-label="Memuat halaman" />
}
