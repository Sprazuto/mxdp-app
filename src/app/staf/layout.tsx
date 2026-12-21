import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Portal Staf',
  description: 'Portal internal staf — absensi dan informasi kelas.',
  robots: 'noindex, nofollow',
}

export default function StaffLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children
}
