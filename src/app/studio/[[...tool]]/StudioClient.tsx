'use client'

import { NextStudio } from 'next-sanity/studio'
import studioConfig from '../../../../sanity/sanity.config'

export function StudioClient() {
  return (
    <div style={{ height: '100vh', width: '100%' }}>
      <NextStudio config={studioConfig} />
    </div>
  )
}
