import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Nutrition } from '../lib/types'
import { num } from '../lib/format'

const Icon = ({ d, size = 24, w = 1.8 }: { d: string; size?: number; w?: number }) => (
  <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
)

const TABS = [
  ['Recipes', '/', 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM9 9h6M9 13h4'],
  ['Groceries', '/groceries', 'M4 5h2l2 10h9l2-7H7M9 19h.01M16 19h.01'],
  ['Scan', '/scan', 'M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M8 9v6M12 9v6M16 9v6'],
  ['Pantry', '/pantry', 'M5 4h14v16H5zM5 12h14M10 8h4M10 16h4'],
  ['Prepped', '/prepped', 'M3 9h18l-1.5 9h-15zM5 6h14'],
] as const

export const Nav = ({ tab }: { tab: string }) => (
  <nav aria-label="Main" className="nav">
    {TABS.map(([name, to, d]) => (
      <a key={name} href={`#${to}`} aria-current={tab === name ? 'page' : undefined}><Icon d={d} w={tab === name ? 2.4 : 1.8} />{name}</a>
    ))}
  </nav>
)

export const Back = ({ to, children }: { to: string; children: ReactNode }) => (
  <a className="back" href={`#${to}`}><Icon d="M15 5l-7 7 7 7" size={18} w={2.4} />{children}</a>
)
export const Gear = () => <Icon d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.500v5" />

const PALETTES = [
  ['#E5C168', '#B9552F', '#3E8E5A'], ['#A63A28', '#D98A2B', '#6B2A20'], ['#D8BE93', '#4B5FA8', '#B9476B'],
  ['#E9DDBF', '#EB8A6A', '#5C9A4C'], ['#7FA65A', '#E5C168', '#8A4B2F'], ['#C98B4E', '#5C9A4C', '#D9553F'],
]
const TINTS = ['#C5DAF8', '#F5CDBF', '#F6E3BF', '#CFE8D2', '#E3D3F2', '#F7D3E2']
const pick = (id: string, n: number) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % n
export const tint = (id: string) => TINTS[pick(id, TINTS.length)]

/** A meal prep container, coloured by recipe so meals are easy to tell apart. */
export function Box({ id, width }: { id: string; width?: number }) {
  const [a, b, c] = PALETTES[pick(id, PALETTES.length)]
  return (
    <svg aria-hidden viewBox="0 0 100 72" style={{ width: width ?? '100%', display: 'block', flex: 'none' }}>
      <rect x="1" y="1" width="98" height="70" rx="13" fill="#14211F" />
      <rect x="7" y="7" width="44" height="58" rx="8" fill={a} /><rect x="56" y="7" width="37" height="27" rx="8" fill={b} /><rect x="56" y="39" width="37" height="26" rx="8" fill={c} />
      <g fill="#fff" opacity=".5">{[[17, 18], [28, 30], [20, 44], [36, 17], [40, 42], [30, 54]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="2.4" />)}<circle cx="67" cy="52" r="4" /><circle cx="80" cy="50" r="5" /></g>
      <path d="M62 15h24M62 23h17" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".45" />
    </svg>
  )
}

export const Macros = ({ n, note }: { n: Nutrition; note: ReactNode }) => (
  <section className="card macros">
    <div>{([[num(n[0]), 'kcal'], [`${num(n[1])} g`, 'protein'], [`${num(n[2])} g`, 'carbs'], [`${num(n[3])} g`, 'fat']] as const).map(([v, l]) => <span key={l}><b>{v}</b>{l}</span>)}</div>
    <p>{note}</p>
  </section>
)

export const Stepper = ({ value, set, min = 0, max = 99, less, more }: { value: number; set: (n: number) => void; min?: number; max?: number; less: string; more: string }) => (
  <div className="stepper">
    <button type="button" aria-label={less} disabled={value <= min} onClick={() => set(value - 1)}>−</button>
    <output>{value}</output>
    <button type="button" aria-label={more} disabled={value >= max} onClick={() => set(value + 1)}>+</button>
  </div>
)

export const Chips = <T extends string>({ options, value, set, label }: { options: readonly T[]; value: T | null; set: (v: T) => void; label: string }) => (
  <div className="chips" role="group" aria-label={label}>{options.map((o) => <button type="button" key={o} aria-pressed={o === value} onClick={() => set(o)}>{o}</button>)}</div>
)

/** A number box that can be empty while typing. Accepts a comma as the decimal point. */
export function NumberBox({ value, set, label, className }: { value: number | null; set: (n: number | null) => void; label: string; className?: string }) {
  const show = (v: number | null) => (v === null ? '' : String(Math.round(v * 10) / 10))
  const [text, setText] = useState(show(value))
  const sent = useRef(value)
  useEffect(() => { if (value !== sent.current) { sent.current = value; setText(show(value)) } }, [value])
  return (
    <input aria-label={label} className={className} inputMode="decimal" value={text} onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const t = e.target.value.replace(',', '.')
        if (!/^\d*\.?\d*$/.test(t)) return
        setText(t)
        sent.current = t === '' || t === '.' ? null : Number(t)
        set(sent.current)
      }} />
  )
}

export function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onCancel={(e) => { e.preventDefault(); close() }} onClick={(e) => { if (e.target === ref.current) close() }}>
      <div className="sheet-in"><header><h2>{title}</h2><button type="button" className="link" onClick={close}>Close</button></header>{children}</div>
    </dialog>
  )
}

type Note = { text: string; undo?: () => void } | null
let note: Note = null
let timer = 0
const watchers = new Set<() => void>()
const setNote = (n: Note) => { note = n; watchers.forEach((w) => w()) }
export function toast(text: string, undo?: () => void) {
  clearTimeout(timer)
  setNote({ text, undo })
  timer = window.setTimeout(() => setNote(null), undo ? 7000 : 3500)
}
export function Toast() {
  const n = useSyncExternalStore((w) => { watchers.add(w); return () => watchers.delete(w) }, () => note)
  return <div className="toast-area" role="status">{n && <div className="toast">{n.text}{n.undo && <button type="button" onClick={() => { n.undo!(); setNote(null) }}>Undo</button>}</div>}</div>
}
