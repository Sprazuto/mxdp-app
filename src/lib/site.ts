/**
 * Public site facts.
 * No official email, phone, WhatsApp, address, or operating hours have been
 * provided or published in the configured CMS, so every contact channel is
 * null. Do not fill these in without owner-verified values.
 */

export const SITE = {
  name: 'Sekolah Ceria',
  fullName: 'Sekolah Ceria',
  tagline: 'Kelompok Bermain & Taman Kanak-Kanak',
  url: 'https://mxdp.vercel.app',
  email: null as string | null,
  phone: null as string | null,
  whatsappNumber: null as string | null,
  address: null as string | null,
  hours: null as string | null,
  demoForms: true,
} as const

export function whatsappHref(message: string): string | null {
  if (!SITE.whatsappNumber) return null
  return `https://wa.me/${SITE.whatsappNumber}?text=${encodeURIComponent(message)}`
}

export const NAV_LINKS = [
  { href: '#filosofi', label: 'Filosofi' },
  { href: '#program', label: 'Program' },
  { href: '#lingkungan', label: 'Lingkungan' },
  { href: '#pendidik', label: 'Pendidik' },
  { href: '#keamanan', label: 'Keamanan' },
  { href: '#admisi', label: 'Admisi' },
] as const
