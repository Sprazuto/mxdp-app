/* Pure claim-code helpers — no next/* or supabase imports so the module
   stays unit-testable under plain `node --test`. The code's authority is
   migration 19's RPC layer; everything here is presentation/input-shaping. */

/* How long a minted code stays redeemable. Mirrored as the default in
   supabase/migrations/19_registration_claim_codes.sql — keep in sync. */
export const CLAIM_CODE_TTL_SECONDS = 7 * 24 * 60 * 60

/* Codes are 8 chars from the migration's 31-symbol unambiguous alphabet
   (no 0/O, 1/I/L). Displayed as XXXX-XXXX; the RPC strips every
   non-alphanumeric before lookup, so display formatting is safe to add. */
export function formatClaimCode(code: string): string {
  const clean = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  return clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean
}

/* WhatsApp handoff text for a freshly minted (or redisplayed) code. The
   code is a bearer secret for ONE registration link — the message says so
   and names its expiry so a stale screenshot is obviously dead. */
export function buildClaimCodeMessage(
  siteName: string,
  code: string,
  expiresAt: string,
  portalUrl?: string
): string {
  const expiry = new Date(expiresAt).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  const where = portalUrl ? `${portalUrl}/dasbor` : 'dasbor orang tua'
  return (
    `Assalamu'alaikum, berikut kode untuk menautkan data anak Anda ke akun ` +
    `portal orang tua ${siteName}: *${formatClaimCode(code)}*\n\n` +
    `Masuk ke ${where}, lalu pilih "Tautkan anak dengan kode" dan masukkan ` +
    `kode di atas. Kode hanya dapat dipakai satu kali dan berlaku sampai ` +
    `${expiry}. Mohon tidak dibagikan kepada pihak lain.`
  )
}
