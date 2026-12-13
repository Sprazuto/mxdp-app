import type { CSSProperties } from 'react'
import type { SiteThemeSettings } from '@/types'

/* ---------------------------------------------------------------------------
   Brand theme — the five pastel anchors of the PAGI palette, resolved once
   and applied as --mx-* custom properties on the root element. Values here
   must stay identical to the --mx-* defaults in src/app/globals.css so the
   default render never changes; Sanity siteSettings.theme overrides per key.
   ------------------------------------------------------------------------- */
export interface BrandTheme {
  pink: string
  peach: string
  mint: string
  sky: string
  lav: string
}

export const DEFAULT_THEME: BrandTheme = {
  pink: '#ff9fc8',
  peach: '#ffd18f',
  mint: '#91e8b8',
  sky: '#8ccdfa',
  lav: '#c0a7f5',
}

export const THEME_CSS_VARS: Record<keyof BrandTheme, string> = {
  pink: '--mx-pink',
  peach: '--mx-peach',
  mint: '--mx-mint',
  sky: '--mx-sky',
  lav: '--mx-lav',
}

export const HEX_COLOR_PATTERN = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/

export function isHexColor(value: string | null | undefined): boolean {
  return typeof value === 'string' && HEX_COLOR_PATTERN.test(value.trim())
}

/* Invalid or missing CMS values fall back per key, so a half-filled theme in
   Studio never breaks the palette. This server-side check is the real
   boundary — the schema's hex validation is only Studio-side UX and can be
   bypassed through the API — so a hostile value can never reach the inline
   style on <html>. */
export function resolveTheme(cms: SiteThemeSettings | null | undefined): BrandTheme {
  const pick = (value: string | null | undefined, fallback: string) => {
    const trimmed = value?.trim()
    return trimmed && isHexColor(trimmed) ? trimmed : fallback
  }
  return {
    pink: pick(cms?.pink, DEFAULT_THEME.pink),
    peach: pick(cms?.peach, DEFAULT_THEME.peach),
    mint: pick(cms?.mint, DEFAULT_THEME.mint),
    sky: pick(cms?.sky, DEFAULT_THEME.sky),
    lav: pick(cms?.lav, DEFAULT_THEME.lav),
  }
}

export function themeToCssVars(theme: BrandTheme): CSSProperties {
  const vars: Record<string, string> = {}
  for (const [key, cssVar] of Object.entries(THEME_CSS_VARS)) {
    vars[cssVar] = theme[key as keyof BrandTheme]
  }
  return vars as CSSProperties
}
