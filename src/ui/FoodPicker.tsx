import { useEffect, useMemo, useState } from 'react'
import { useData } from '../data'
import { db, newId } from '../db'
import { AISLES, PLACES, type Food, type Nutrition, type Place } from '../lib/types'
import { macros } from '../lib/format'
import { words } from '../lib/parse'
import { LabelFields, type Label, labelNutrition } from './LabelFields'
import { Chips, Sheet } from './parts'

type UsdaRow = [id: string, name: string, kcal: number, protein: number, carbs: number, fat: number]
let usda: Promise<UsdaRow[]> | undefined
const loadUsda = () => (usda ??= fetch(`${import.meta.env.BASE_URL}usda.json`).then((r) => { if (!r.ok) throw new Error(); return r.json() }).catch((e) => { usda = undefined; throw e }))

/** Finds a food in the common list, then in the full USDA table, or makes a new one. */
export function FoodPicker({ start = '', pick, close }: { start?: string; pick: (f: Food) => void; close: () => void }) {
  const { foods } = useData()
  const [q, setQ] = useState(start)
  const [making, setMaking] = useState(false)
  const [rows, setRows] = useState<UsdaRow[]>([])
  useEffect(() => { loadUsda().then(setRows, () => {}) }, [])
  const want = words(q)
  const fits = (text: string) => { const have = words(text); return want.every((w) => have.some((h) => h.startsWith(w))) }
  const common = useMemo(() => [...foods.values()].filter((f) => fits(`${f.name} ${f.names.join(' ')}`)).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 40), [foods, q])
  const more = useMemo(() => {
    if (q.trim().length < 3) return []
    const known = new Set([...foods.values()].map((f) => f.usda))
    return rows.filter((r) => !known.has(r[0]) && fits(r[1])).sort((a, b) => a[1].length - b[1].length).slice(0, 25)
  }, [rows, q, foods])

  const useUsda = async (r: UsdaRow) => {
    const f: Food = { id: `usda-${r[0]}`, name: r[1], n: [r[2], r[3], r[4], r[5]], aisle: 'Other', place: 'Cupboard', names: [], usda: r[0], mine: true }
    await db.foods.put(f); pick(f)
  }
  if (making) return <Sheet title="Add your own food" close={close}><NewFood name={q} done={pick} /></Sheet>
  return (
    <Sheet title="Pick a food" close={close}>
      <input className="field" aria-label="Search foods" placeholder="Search foods" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="picks">
        {common.map((f) => <li key={f.id}><button type="button" onClick={() => pick(f)}><b>{f.name}</b><span>{macros(f.n)} per 100 g</span></button></li>)}
      </ul>
      {more.length > 0 && <><h3>More from the USDA food table</h3><ul className="picks">{more.map((r) => <li key={r[0]}><button type="button" onClick={() => useUsda(r)}><b>{r[1]}</b><span>{macros([r[2], r[3], r[4], r[5]])} per 100 g</span></button></li>)}</ul></>}
      {!common.length && !more.length && <p>No food matches “{q}”.</p>}
      <button type="button" className="btn ghost" onClick={() => setMaking(true)}>Add your own food</button>
    </Sheet>
  )
}

function NewFood({ name: first, done }: { name: string; done: (f: Food) => void }) {
  const [name, setName] = useState(first)
  const [aisle, setAisle] = useState('Other')
  const [place, setPlace] = useState<Place>('Cupboard')
  const [label, setLabel] = useState<Label>({ serving: 100, n: [null, null, null, null] })
  const n = labelNutrition(label)
  const save = async () => {
    const f: Food = { id: newId(), name: name.trim(), n: n as Nutrition, aisle, place, names: [], mine: true }
    await db.foods.put(f); done(f)
  }
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); if (name.trim() && n) void save() }}>
      <label className="lab">Name<input className="field" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <LabelFields label={label} set={setLabel} />
      <label className="lab">Store aisle<select className="field" value={aisle} onChange={(e) => setAisle(e.target.value)}>{AISLES.map((a) => <option key={a}>{a}</option>)}</select></label>
      <div className="lab">Kept in<Chips label="Kept in" options={PLACES} value={place} set={setPlace} /></div>
      <button className="btn" disabled={!name.trim() || !n}>Save food</button>
    </form>
  )
}
