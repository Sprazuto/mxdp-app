'use client'

import Script from 'next/script'
import { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { Ref } from 'react'

/* Explicit-render Cloudflare Turnstile mount for the admission forms.
   Tokens are single-use and expire, so the parent form keeps a
   TurnstileWidgetHandle and calls reset() after every completed request
   attempt before allowing a retry. */

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string
          action: string
          callback: (token: string) => void
          'expired-callback': () => void
          'error-callback': () => void
          'timeout-callback': () => void
        }
      ) => string
      reset: (widgetId: string) => void
      remove: (widgetId: string) => void
    }
  }
}

export type TurnstileWidgetHandle = {
  /* Discards the current token and asks the widget for a fresh one. */
  reset: () => void
}

export function TurnstileWidget({
  sitekey,
  action,
  onToken,
  ref,
}: {
  sitekey: string
  action: string
  /* Fires with the fresh token on solve, null whenever the widget drops
     it (expiry, error, timeout, reset). */
  onToken: (token: string | null) => void
  ref?: Ref<TurnstileWidgetHandle>
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const widgetId = useRef<string | null>(null)
  const onTokenRef = useRef(onToken)
  /* api.js plus its challenge payload is the homepage's heaviest script
     (~300KB transferred, seconds of main-thread work on mobile), so it stays
     unloaded until the widget nears the viewport. The container's min-height
     below is observed from first paint, reserving the space either way —
     and where IntersectionObserver is missing the widget loads outright. */
  const [nearViewport, setNearViewport] = useState(
    () => typeof IntersectionObserver === 'undefined'
  )

  useEffect(() => {
    onTokenRef.current = onToken
  }, [onToken])

  useEffect(() => {
    const el = containerRef.current
    if (!el || nearViewport) return
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setNearViewport(true)
          io.disconnect()
        }
      },
      { rootMargin: '600px 0px' }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [nearViewport])

  const renderWidget = useCallback(() => {
    if (!containerRef.current || widgetId.current !== null || !window.turnstile) {
      return
    }
    const clearToken = () => onTokenRef.current(null)
    widgetId.current = window.turnstile.render(containerRef.current, {
      sitekey,
      action,
      callback: (token) => onTokenRef.current(token),
      'expired-callback': clearToken,
      'error-callback': clearToken,
      'timeout-callback': clearToken,
    })
  }, [sitekey, action])

  useImperativeHandle(
    ref,
    () => ({
      reset: () => {
        if (widgetId.current !== null && window.turnstile) {
          window.turnstile.reset(widgetId.current)
          onTokenRef.current(null)
        }
      },
    }),
    []
  )

  useEffect(() => {
    /* Covers the case where api.js finished loading before this mount
       (e.g. a previous tab's instance already fetched it). */
    renderWidget()
    return () => {
      if (widgetId.current !== null && window.turnstile) {
        window.turnstile.remove(widgetId.current)
        widgetId.current = null
      }
    }
  }, [renderWidget])

  return (
    <>
      {nearViewport ? (
        <Script
          src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
          strategy="afterInteractive"
          onReady={renderWidget}
        />
      ) : null}
      <div ref={containerRef} style={{ marginTop: '1rem', minHeight: '65px' }} />
    </>
  )
}
