'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'

export interface GalleryLightboxPhoto {
  id: string
  url: string
  caption: string | null
  alt: string
}

/* Sederhana tapi lengkap: klik thumbnail membuka overlay, Esc/klik latar
   menutup, panah kiri-kanan berpindah foto. Scroll halaman dikunci selama
   overlay terbuka. */
export function GalleryLightbox({ photos }: { photos: GalleryLightboxPhoto[] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  const close = useCallback(() => setOpenIndex(null), [])
  const step = useCallback(
    (delta: number) => {
      setOpenIndex((current) =>
        current === null
          ? current
          : (current + delta + photos.length) % photos.length
      )
    },
    [photos.length]
  )

  useEffect(() => {
    if (openIndex === null) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
      if (event.key === 'ArrowLeft') step(-1)
      if (event.key === 'ArrowRight') step(1)
    }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [openIndex, close, step])

  const active = openIndex === null ? null : photos[openIndex]

  return (
    <>
      <ul className="gal-grid" role="list">
        {photos.map((photo, index) => (
          <li key={photo.id}>
            <button
              type="button"
              className="gal-thumb"
              onClick={() => setOpenIndex(index)}
              aria-label={`Perbesar foto ${index + 1}${photo.caption ? `: ${photo.caption}` : ''}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- Supabase-hosted; sized by .gal-thumb */}
              <img src={photo.url} alt={photo.alt} loading="lazy" />
            </button>
          </li>
        ))}
      </ul>

      {active && (
        <div
          className="gal-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau foto"
          onClick={close}
        >
          <figure className="gal-lightbox__frame" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element -- full-size preview from Supabase Storage */}
            <img src={active.url} alt={active.alt} className="gal-lightbox__img" />
            <figcaption className="gal-lightbox__bar">
              <span className="gal-lightbox__caption">
                {active.caption ?? active.alt}
              </span>
              <span className="gal-lightbox__count">
                {(openIndex ?? 0) + 1} / {photos.length}
              </span>
            </figcaption>
          </figure>
          <button
            type="button"
            ref={closeRef}
            className="gal-lightbox__btn gal-lightbox__close"
            onClick={close}
            aria-label="Tutup pratinjau"
          >
            <X aria-hidden="true" />
          </button>
          {photos.length > 1 && (
            <>
              <button
                type="button"
                className="gal-lightbox__btn gal-lightbox__prev"
                onClick={(e) => {
                  e.stopPropagation()
                  step(-1)
                }}
                aria-label="Foto sebelumnya"
              >
                <ChevronLeft aria-hidden="true" />
              </button>
              <button
                type="button"
                className="gal-lightbox__btn gal-lightbox__next"
                onClick={(e) => {
                  e.stopPropagation()
                  step(1)
                }}
                aria-label="Foto berikutnya"
              >
                <ChevronRight aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      )}
    </>
  )
}
