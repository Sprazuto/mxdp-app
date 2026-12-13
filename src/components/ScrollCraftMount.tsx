'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Script from 'next/script'
import type { ScrollCraftApi } from '@/types'

/* Same breakpoint as the static degrade in globals.css: below it every
   scrollcraft device is already collapsed to plain native scroll, so
   mounting the engine there only pays for measuring work nobody sees —
   plus its download, parse and a load-time long task. */
const MOBILE_QUERY = '(max-width: 860px)'

export default function ScrollCraftMount() {
  const apiRef = useRef<ScrollCraftApi | null>(null)
  const [enabled, setEnabled] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY)
    const update = () => setEnabled(!mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])

  /* Crossing into the degraded viewport tears the engine down so its
     scroll/rAF work stops instead of fighting the !important overrides. */
  useEffect(() => {
    if (enabled) return
    apiRef.current?.destroy()
    apiRef.current = null
  }, [enabled])

  const handleReady = useCallback(() => {
    const sc = window.ScrollCraft
    if (!sc || apiRef.current || window.matchMedia(MOBILE_QUERY).matches) return
    apiRef.current = sc.mount(document.body)
  }, [])

  useEffect(() => {
    return () => {
      apiRef.current?.destroy()
      apiRef.current = null
    }
  }, [])

  if (!enabled) return null
  return (
    <Script
      src="/scrollcraft/scrollcraft.js"
      strategy="afterInteractive"
      onReady={handleReady}
    />
  )
}
