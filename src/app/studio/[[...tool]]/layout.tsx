import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'MXDP Studio - CMS',
  description: 'Sanity Studio for MXDP content management.',
  robots: 'noindex, nofollow',
}

export default function StudioLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children
}
