'use client'

import dynamic from 'next/dynamic'
import { useEffect, useRef, useState } from 'react'
import type { ComponentProps } from 'react'

/* The form bundle (zod schemas + controls + Turnstile wiring) is the
   heaviest client code on the landing page, and it sits near the bottom —
   hold it back until the admissions section nears the viewport. The shell
   reserves a min-height so late mounting never shifts the layout; where
   IntersectionObserver is missing the form renders outright. */
const Inner = dynamic(() => import('./admission-forms').then((m) => m.AdmissionForms), {
  ssr: false,
})

export default function LazyAdmissionForms(props: ComponentProps<typeof Inner>) {
  const ref = useRef<HTMLDivElement>(null)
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
    <div ref={ref} className="admissions-form-mount">
      {near ? <Inner {...props} /> : <div className="admissions-form-mount__placeholder" aria-hidden="true" />}
    </div>
  )
}
