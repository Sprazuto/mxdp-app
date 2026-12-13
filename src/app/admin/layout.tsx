import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'MXDP Admin',
  description: 'Internal back office for MXDP applicant follow-up.',
  robots: 'noindex, nofollow',
}

export default function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children
}
