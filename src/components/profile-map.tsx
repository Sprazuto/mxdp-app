'use client'

import dynamic from 'next/dynamic'
import type { ComponentProps } from 'react'

/* SSR stays a plain placeholder: the Leaflet bundle and the OSM tiles only
   load in the browser (leaflet's UMD build touches window at import, so it
   cannot be server-rendered). */
const Inner = dynamic(() => import('./profile-map-inner'), {
  ssr: false,
  loading: () => <div className="profile-map__placeholder" aria-hidden="true" />,
})

export default function ProfileMap(props: ComponentProps<typeof Inner>) {
  return (
    <div className="profile-map" role="region" aria-label={props.label}>
      <Inner {...props} />
    </div>
  )
}
