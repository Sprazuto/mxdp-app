import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Studio Konten',
  description: 'Pengelolaan konten situs sekolah.',
  robots: 'noindex, nofollow',
}

export default function StudioLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children
}
