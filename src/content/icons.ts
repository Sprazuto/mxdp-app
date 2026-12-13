/* Fixed icon vocabulary for CMS-driven homepage lists. Keys are stored in
   Sanity; the public page maps each key to a Lucide component and Studio shows
   the Indonesian labels below. Keep both lists in sync. */
export const HOME_ICON_KEYS = [
  'sun',
  'tree',
  'book',
  'palette',
  'droplets',
  'utensils',
  'blocks',
  'heart',
  'sprout',
  'door',
  'camera',
  'shapes',
  'baby',
  'sparkles',
  'rocket',
  'graduation-cap',
] as const

export type HomeIconKey = (typeof HOME_ICON_KEYS)[number]

export const HOME_ICON_LABELS: Record<HomeIconKey, string> = {
  sun: 'Matahari',
  tree: 'Pohon',
  book: 'Buku',
  palette: 'Palet seni',
  droplets: 'Air',
  utensils: 'Alat makan',
  blocks: 'Balok',
  heart: 'Hati & jabat tangan',
  sprout: 'Tunas',
  door: 'Pintu',
  camera: 'Kamera',
  shapes: 'Bentuk',
  baby: 'Bayi',
  sparkles: 'Kilau',
  rocket: 'Roket',
  'graduation-cap': 'Topi wisuda',
}

export function isHomeIconKey(value: string | null | undefined): value is HomeIconKey {
  return (HOME_ICON_KEYS as readonly string[]).includes(value ?? '')
}
