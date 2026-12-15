'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Menu, X, CalendarDays } from 'lucide-react'
import { NAV_LINKS } from '@/lib/site'
import type { SiteInfo } from '@/lib/site'
import { ParentAuthLink } from '@/components/parent-auth-link'

const FOCUSABLE = 'a[href], button:not([disabled])'

export function MobileNav({ site }: { site: SiteInfo }) {
  const [open, setOpen] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)

  /* Every close path — Escape, the close button, or a link — returns focus to
     the toggle. The restore is deferred one frame: a nav link's default
     fragment navigation runs after the click handler and drops focus to
     <body>, so focusing synchronously would be undone. */
  const close = useCallback(() => {
    setOpen(false)
    requestAnimationFrame(() => toggleRef.current?.focus())
  }, [])

  useEffect(() => {
    if (!open) return
    document.body.style.overflow = 'hidden'
    const panel = panelRef.current
    const firstLink = panel?.querySelector<HTMLElement>(FOCUSABLE)
    firstLink?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
        return
      }
      if (e.key !== 'Tab' || !panel) return
      const items = panel.querySelectorAll<HTMLElement>(FOCUSABLE)
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      /* aria-modal claims the dialog owns the tab order: wrap at both ends
         and pull focus back inside if it ever lands outside the panel. */
      if (e.shiftKey && (active === first || !panel.contains(active))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (active === last || !panel.contains(active))) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', onKey)
    }
  }, [open, close])

  return (
    <>
      <button
        type="button"
        className="nav-toggle"
        ref={toggleRef}
        aria-label={open ? 'Tutup menu' : 'Buka menu'}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
      </button>

      <div className="mnav" data-open={open} ref={panelRef} role="dialog" aria-modal="true" aria-label="Menu navigasi" aria-hidden={!open}>
        <div className="mnav__top">
          <span className="wordmark">
            {site.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- arbitrary CMS-hosted mark; sized by .wordmark__mark
              <img src={site.logoUrl} alt="" className="wordmark__mark" />
            ) : null}
            <span className="wordmark__text">
              <span className="wordmark__name">{site.name}</span>
              <span className="wordmark__sub">Kelompok Bermain & TK</span>
            </span>
          </span>
          <button type="button" className="nav-toggle" aria-label="Tutup menu" onClick={close}>
            <X aria-hidden="true" />
          </button>
        </div>
        <nav className="mnav__links" aria-label="Navigasi seluler">
          {NAV_LINKS.map((link, i) => (
            <a key={link.href} href={link.href} onClick={close}>
              <small>{String(i + 1).padStart(2, '0')}</small>
              {link.label}
            </a>
          ))}
        </nav>
        <div className="mnav__foot">
          <ParentAuthLink className="mx-btn mx-btn--ghost mnav__auth" onNavigate={close} />
          <a href="#kunjung" className="mx-btn mx-btn--primary" onClick={close}>
            <CalendarDays aria-hidden="true" />
            Jadwalkan Kunjungan
          </a>
          {site.hours || site.email ? (
            <p className="mnav__meta">
              {site.hours}
              {site.hours && site.email ? <br /> : null}
              {site.email}
            </p>
          ) : null}
        </div>
      </div>
    </>
  )
}
