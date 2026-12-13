import { ImageResponse } from 'next/og'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { SiteInfo } from '@/lib/site'

/* Shared renderer for the opengraph-image and twitter-image metadata routes:
   the site name + tagline on the PAGI paper canvas, carrying the resolved
   brand theme so a Sanity theme override repaints the card too. Fredoka is
   bundled under src/app/fonts (OFL) — the OG renderer cannot reach
   next/font's runtime fonts. */
export const OG_SIZE = { width: 1200, height: 630 }

const fontsDir = join(process.cwd(), 'src/app/fonts')

let fonts: Promise<[Buffer, Buffer]> | null = null
function loadFonts(): Promise<[Buffer, Buffer]> {
  fonts ??= Promise.all([
    readFile(join(fontsDir, 'Fredoka-SemiBold.ttf')),
    readFile(join(fontsDir, 'Fredoka-Medium.ttf')),
  ])
  return fonts
}

export async function ogImageResponse(site: SiteInfo): Promise<ImageResponse> {
  const [semiBold, medium] = await loadFonts()
  const { pink, peach, mint, sky, lav } = site.theme
  const rainbow = `linear-gradient(90deg, ${pink} 0%, ${peach} 25%, ${mint} 50%, ${sky} 75%, ${lav} 100%)`
  const chips = [pink, peach, mint, sky, lav]

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#fbf7f1',
          padding: '72px 96px',
          fontFamily: 'Fredoka',
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: 22,
            display: 'flex',
            background: rainbow,
          }}
        />
        <div
          style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            height: 22,
            display: 'flex',
            background: rainbow,
          }}
        />
        <div style={{ display: 'flex', gap: 18, marginBottom: 44 }}>
          {chips.map((color) => (
            <div
              key={color}
              style={{
                width: 46,
                height: 46,
                borderRadius: 16,
                background: color,
                display: 'flex',
              }}
            />
          ))}
        </div>
        <div
          style={{
            display: 'flex',
            fontSize: 92,
            fontWeight: 600,
            lineHeight: 1.05,
            letterSpacing: '-0.018em',
            color: '#2e2739',
            textAlign: 'center',
            maxWidth: '100%',
          }}
        >
          {site.name}
        </div>
        <div
          style={{
            display: 'flex',
            marginTop: 24,
            fontSize: 42,
            fontWeight: 500,
            lineHeight: 1.16,
            color: '#6a6075',
            textAlign: 'center',
            maxWidth: '100%',
          }}
        >
          {site.tagline}
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts: [
        { name: 'Fredoka', data: semiBold, weight: 600, style: 'normal' },
        { name: 'Fredoka', data: medium, weight: 500, style: 'normal' },
      ],
    }
  )
}
