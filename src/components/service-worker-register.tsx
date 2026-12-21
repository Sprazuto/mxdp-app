'use client'

import { useEffect } from 'react'

/* Registers /sw.js after window load so it never competes with first paint
   or the ScrollCraft mount path. Production only — in dev a live worker
   would pin stale caches across hot reloads. */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return
    if (!('serviceWorker' in navigator)) return
    const register = () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {})
    }
    if (document.readyState === 'complete') {
      register()
      return
    }
    window.addEventListener('load', register)
    return () => window.removeEventListener('load', register)
  }, [])
  return null
}
