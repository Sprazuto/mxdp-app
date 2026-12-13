'use client'

import { useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Select } from '@base-ui/react/select'
import { Popover } from '@base-ui/react/popover'
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'

export type SelectOption = { value: string; label: string }

type ControlA11y = {
  id: string
  invalid?: boolean
  describedBy?: string
}

export function FormSelect({
  id,
  invalid,
  describedBy,
  value,
  onChange,
  options,
  placeholder,
  ariaLabel,
}: ControlA11y & {
  value: string
  onChange: (value: string) => void
  options: SelectOption[]
  placeholder: string
  ariaLabel?: string
}) {
  const items = useMemo(() => options.map((o) => ({ value: o.value, label: o.label })), [options])
  return (
    <Select.Root
      items={items}
      value={value || null}
      onValueChange={(v) => onChange(typeof v === 'string' ? v : '')}
    >
      <Select.Trigger
        id={id}
        className="mx-control mx-select"
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        aria-label={ariaLabel}
      >
        <Select.Value className="mx-control__value" placeholder={placeholder} />
        <Select.Icon className="mx-control__icon">
          <ChevronDown aria-hidden="true" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner className="mx-pop-positioner" sideOffset={6} alignItemWithTrigger={false}>
          <Select.Popup className="mx-pop mx-select__popup">
            <Select.List className="mx-select__list">
              {options.map((o) => (
                <Select.Item key={o.value} value={o.value} className="mx-select__item">
                  <Select.ItemText>{o.label}</Select.ItemText>
                  <Select.ItemIndicator className="mx-select__check">
                    <Check aria-hidden="true" />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  )
}

const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]
const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
const WEEKDAYS_LONG = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']

const pad = (n: number) => String(n).padStart(2, '0')
const toIso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`

function parseIso(iso: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!match) return null
  return { y: Number(match[1]), m: Number(match[2]) - 1, d: Number(match[3]) }
}

function formatLong(iso: string): string {
  const p = parseIso(iso)
  if (!p) return ''
  const weekday = WEEKDAYS_LONG[new Date(p.y, p.m, p.d).getDay()]
  return `${weekday}, ${p.d} ${MONTHS[p.m]} ${p.y}`
}

function addDays(iso: string, delta: number): string {
  const p = parseIso(iso)!
  const dt = new Date(p.y, p.m, p.d + delta)
  return toIso(dt.getFullYear(), dt.getMonth(), dt.getDate())
}

export function todayIso(): string {
  const now = new Date()
  return toIso(now.getFullYear(), now.getMonth(), now.getDate())
}

export function DatePicker({
  id,
  invalid,
  describedBy,
  value,
  onChange,
  placeholder,
  min,
  max,
  initialView,
}: ControlA11y & {
  value: string
  onChange: (value: string) => void
  placeholder: string
  min?: string
  max?: string
  initialView?: string
}) {
  const [open, setOpen] = useState(false)
  const anchor = value || initialView || todayIso()
  const [view, setView] = useState(() => {
    const p = parseIso(anchor)!
    return { y: p.y, m: p.m }
  })
  const [focusIso, setFocusIso] = useState(anchor)
  const gridRef = useRef<HTMLDivElement>(null)

  const inRange = (iso: string) => (!min || iso >= min) && (!max || iso <= max)

  const minY = parseIso(min ?? '')?.y ?? new Date().getFullYear() - 10
  const maxY = parseIso(max ?? '')?.y ?? new Date().getFullYear() + 2
  const years = useMemo(() => {
    const out: SelectOption[] = []
    for (let y = maxY; y >= minY; y--) out.push({ value: String(y), label: String(y) })
    return out
  }, [minY, maxY])
  const months = useMemo(() => MONTHS.map((label, i) => ({ value: String(i), label })), [])

  const firstWeekday = (new Date(view.y, view.m, 1).getDay() + 6) % 7
  const daysInMonth = new Date(view.y, view.m + 1, 0).getDate()
  const cells: (string | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => toIso(view.y, view.m, i + 1)),
  ]

  const viewPrefix = `${view.y}-${pad(view.m + 1)}-`
  const tabbableIso = focusIso.startsWith(viewPrefix) ? focusIso : `${viewPrefix}01`

  const shiftMonth = (delta: number) => {
    const dt = new Date(view.y, view.m + delta, 1)
    setView({ y: dt.getFullYear(), m: dt.getMonth() })
    setFocusIso(toIso(dt.getFullYear(), dt.getMonth(), 1))
  }

  const moveFocus = (iso: string) => {
    const p = parseIso(iso)!
    setFocusIso(iso)
    if (p.y !== view.y || p.m !== view.m) setView({ y: p.y, m: p.m })
    requestAnimationFrame(() => {
      gridRef.current?.querySelector<HTMLButtonElement>(`[data-iso="${iso}"]`)?.focus()
    })
  }

  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    if (e.key in steps) {
      e.preventDefault()
      moveFocus(addDays(tabbableIso, steps[e.key]))
    }
  }

  const pick = (iso: string) => {
    onChange(iso)
    setOpen(false)
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) {
          const p = parseIso(anchor)!
          setView({ y: p.y, m: p.m })
          setFocusIso(anchor)
        }
        setOpen(next)
      }}
    >
      <Popover.Trigger
        id={id}
        className="mx-control mx-date"
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        aria-haspopup="dialog"
      >
        <span className="mx-control__value" data-placeholder={value ? undefined : ''}>
          {value ? formatLong(value) : placeholder}
        </span>
        <span className="mx-control__icon">
          <CalendarDays aria-hidden="true" />
        </span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className="mx-pop-positioner" sideOffset={6} align="start">
          <Popover.Popup className="mx-pop mx-cal" aria-label="Pilih tanggal"
            initialFocus={() => gridRef.current?.querySelector<HTMLElement>('[tabindex="0"]') ?? true}
          >
            <div className="mx-cal__head">
              <button type="button" className="mx-cal__nav" onClick={() => shiftMonth(-1)} aria-label="Bulan sebelumnya">
                <ChevronLeft aria-hidden="true" />
              </button>
              <div className="mx-cal__selects">
                <FormSelect
                  id={`${id}-month`}
                  ariaLabel="Bulan"
                  value={String(view.m)}
                  onChange={(v) => setView((s) => ({ ...s, m: Number(v) }))}
                  options={months}
                  placeholder="Bulan"
                />
                <FormSelect
                  id={`${id}-year`}
                  ariaLabel="Tahun"
                  value={String(view.y)}
                  onChange={(v) => setView((s) => ({ ...s, y: Number(v) }))}
                  options={years}
                  placeholder="Tahun"
                />
              </div>
              <button type="button" className="mx-cal__nav" onClick={() => shiftMonth(1)} aria-label="Bulan berikutnya">
                <ChevronRight aria-hidden="true" />
              </button>
            </div>
            <div className="mx-cal__week" aria-hidden="true">
              {WEEKDAYS.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>
            <div className="mx-cal__grid" ref={gridRef} onKeyDown={onGridKey}>
              {cells.map((iso, i) =>
                iso ? (
                  <button
                    key={iso}
                    type="button"
                    data-iso={iso}
                    className="mx-cal__day"
                    aria-label={formatLong(iso)}
                    aria-pressed={iso === value}
                    aria-current={iso === todayIso() ? 'date' : undefined}
                    disabled={!inRange(iso)}
                    tabIndex={iso === tabbableIso ? 0 : -1}
                    onClick={() => pick(iso)}
                  >
                    {Number(iso.slice(8))}
                  </button>
                ) : (
                  <span key={`pad-${i}`} />
                )
              )}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
