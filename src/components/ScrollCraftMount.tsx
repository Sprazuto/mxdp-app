'use client'

import { useCallback, useEffect, useRef } from 'react'
import Script from 'next/script'
import type { ScrollCraftApi } from '@/types'

export default function ScrollCraftMount() {
  const apiRef = useRef<ScrollCraftApi | null>(null)

  const handleReady = useCallback(() => {
    const sc = window.ScrollCraft
    if (!sc || apiRef.current) return
    apiRef.current = sc.mount(document.body)
  }, [])

  useEffect(() => {
    return () => {
      apiRef.current?.destroy()
      apiRef.current = null
    }
  }, [])

  return (
    <Script
      src="/scrollcraft/scrollcraft.js"
      strategy="afterInteractive"
      onReady={handleReady}
    />
  )
}
