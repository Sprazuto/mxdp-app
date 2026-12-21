'use client'

import dynamic from 'next/dynamic'
import { useEffect, useRef, useState } from 'react'
import type { ComponentProps } from 'react'

/* SSR stays a plain placeholder: the Leaflet bundle and the OSM tiles only
   load in the browser (leaflet's UMD build touches window at import, so it
   cannot be server-rendered). */
const Inner = dynamic(() => import('./profile-map-inner'), {
  ssr: false,
  loading: () => <div className="profile-map__placeholder" aria-hidden="true" />,
})

export default function ProfileMap(props: ComponentProps<typeof Inner>) {
  const ref = useRef<HTMLDivElement>(null)
  /* The map sits far below the fold — hold back the Leaflet chunk and tile
     fetches until the section is near instead of paying them at load; where
     IntersectionObserver is missing the map mounts outright. */
  const [near, setNear] = useState(
    () => typeof IntersectionObserver === 'undefined'
  )

  useEffect(() => {
    const el = ref.current
    if (!el || near) return
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setNear(true)
          io.disconnect()
        }
      },
      { rootMargin: '600px 0px' }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [near])

  return (
    <div ref={ref} className="profile-map" role="region" aria-label={props.label}>
      {near ? (
        <Inner {...props} />
      ) : (
        <div className="profile-map__placeholder" aria-hidden="true" />
      )}
    </div>
  )
}
