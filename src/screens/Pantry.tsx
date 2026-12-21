import { useState } from 'react'
import { useData } from '../data'
import { addLot, db, setStaple } from '../db'
import { daysUntil, sayDay, today } from '../lib/dates'
import { counted, grams, macros, plural, sayAmount } from '../lib/format'
import { byDate, lotNutrition } from '../lib/pantry'
import { PLACES, type Food, type Lot, type Place } from '../lib/types'
import { FoodPicker } from '../ui/FoodPicker'
import { Chips, NumberBox, Sheet, toast } from '../ui/parts'

/** Dates this close are marked, so food gets used in time. */
const SOON_DAYS = 3

export function Pantry() {
  const d = useData()
  const [where, setWhere] = useState<'All' | Place>('All')
  const [picking, setPicking] = useState(false)
  const [adding, setAdding] = useState<Food | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const lots = d.lots.filter((l) => where === 'All' || l.place === where).sort((a, b) => PLACES.indexOf(a.place) - PLACES.indexOf(b.place) || byDate(a, b))
  const editing = d.lots.find((l) => l.id === open)
  const name = (l: Lot) => d.foods.get(l.foodId)?.name ?? 'Missing food'
  return (
    <main>
      <header className="top"><h1>Pantry</h1><div className="row"><button type="button" className="btn ghost small" onClick={() => setPicking(true)}>Add</button><a className="btn small" href="#/scan">Scan</a></div></header>
      <Chips label="Kept in" options={['All', ...PLACES] as const} value={where} set={setWhere} />
      {lots.some((l) => l.addedOn === today() && !l.level) && <p className="soft">Blue amounts were added today.</p>}
      {lots.length ? <ul className="card list">{lots.map((l) => {
        const left = l.bestBefore ? daysUntil(l.bestBefore) : null
        const food = d.foods.get(l.foodId)
        return <li key={l.id}><button type="button" className="lot" onClick={() => setOpen(l.id)}>
          <span className="grow"><b>{name(l)}</b><span className={left !== null && left <= SOON_DAYS ? 'soon' : ''}>{l.bestBefore ? `${left! < 0 ? 'Was best before' : left! <= SOON_DAYS ? 'Use by' : 'Best before'} ${sayDay(l.bestBefore)}` : 'No date'}</span></span>
          {!l.level && <span className="amount"><b>{sayAmount(l.grams, food)}</b>{l.addedOn === today() && <span className="blue">+{sayAmount(l.addedGrams, food)}</span>}</span>}</button>
          {l.level && <button type="button" className={l.level === 'low' ? 'level low' : 'level'} aria-label={`${name(l)}: ${l.level === 'low' ? 'running low' : 'have'}. Tap to change`} onClick={() => db.lots.update(l.id, { level: l.level === 'low' ? 'have' : 'low' })}>{l.level === 'low' ? 'Running low' : 'Have'}</button>}</li>
      })}</ul> : <section className="card pad stack"><h2>{where === 'All' ? 'Your pantry is empty' : `Nothing in the ${where.toLowerCase()}`}</h2><p>Scan your groceries, or add what you already have at home.</p></section>}
      {picking && <FoodPicker close={() => setPicking(false)} pick={(f) => { setPicking(false); setAdding(f) }} />}
      {adding && <LotSheet title={`Add ${adding.name.toLowerCase()}`} food={adding} close={() => setAdding(null)} save={(x) => addLot({ foodId: adding.id, ...x })} />}
      {editing && <LotSheet title={name(editing)} food={d.foods.get(editing.foodId)} lot={editing} close={() => setOpen(null)}
        note={`${d.products.get(editing.barcode ?? '')?.name ?? 'Added by hand'}. ${macros(lotNutrition(editing, d))} per 100 g.`}
        save={(x) => db.lots.update(editing.id, editing.level ? { ...x, grams: 0 } : x)}
        remove={async () => { await db.lots.delete(editing.id); toast(`${name(editing)} removed`, () => void db.lots.put(editing)) }} />}
    </main>
  )
}

function LotSheet({ title, food, lot, note, close, save, remove }: {
  title: string; food?: Food; lot?: Lot; note?: string; close: () => void
  save: (x: { grams: number; place: Place; bestBefore?: string }) => Promise<unknown>; remove?: () => Promise<unknown>
}) {
  const [g, setG] = useState<number | null>(lot?.grams ?? (food?.unit ? food.each! : null))
  const [place, setPlace] = useState<Place>(lot?.place ?? food?.place ?? 'Cupboard')
  const byCount = counted(food), unit = byCount ? food!.each! : 1
  const [date, setDate] = useState(lot?.bestBefore ?? '')
  return (
    <Sheet title={title} close={close}>
      {note && <p className="soft">{note}</p>}
      <div className="card form">
        {!food?.staple && <label><b>{byCount ? `How many ${plural(2, food!.unit!).slice(2)}` : 'Amount, in g'}</b><NumberBox className="g" label="Amount" value={g === null ? null : g / unit} set={(v) => setG(v === null ? null : v * unit)} /></label>}
        <label><b>Best before</b><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      </div>
      {!lot && food?.each && !byCount && !food.staple && <p className="soft">1 {food.unit} is about {grams(food.each)}.</p>}
      <Chips label="Kept in" options={PLACES} value={place} set={setPlace} />
      <button type="button" className="btn" disabled={!g && !food?.staple} onClick={async () => { await save({ grams: g ?? 0, place, bestBefore: date || undefined }); close() }}>Save</button>
      {lot && food && <button type="button" className="btn ghost" onClick={async () => { await setStaple(food, !food.staple, food.each ?? 100); close() }}>{food.staple ? 'Track this in grams' : 'Track as have or running low'}</button>}
      {remove && <button type="button" className="btn danger" onClick={async () => { close(); await remove() }}>Used up or thrown out</button>}
    </Sheet>
  )
}
