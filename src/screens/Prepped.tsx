import { useState } from 'react'
import { useData } from '../data'
import { db, deleteBatch, eatOne, freezeOne, thawOne } from '../db'
import { daysUntil, sayDay, today } from '../lib/dates'
import { macros, num, plural } from '../lib/format'
import { eatenTotal, portionsLeft } from '../lib/pantry'
import type { Batch } from '../lib/types'
import { Box, Sheet, toast } from '../ui/parts'

export function Prepped() {
  const d = useData()
  const [open, setOpen] = useState<string | null>(null)
  const live = d.batches.filter((b) => portionsLeft(b) > 0).sort((a, b) => +(b.fridge > 0) - +(a.fridge > 0) || a.fridgeBy.localeCompare(b.fridgeBy))
  const all = live.reduce((n, b) => n + portionsLeft(b), 0)
  const e = eatenTotal(d.eaten, today())
  const meals = d.eaten.filter((x) => x.on === today()).length
  const chosen = d.batches.find((b) => b.id === open)
  const eat = async (b: Batch) => { const undo = await eatOne(b.id); if (undo) toast(`Logged ${num(b.n[0])} kcal`, () => void undo()) }
  return (
    <main>
      <header><h1>Prepped meals</h1><p className="soft">{plural(all, 'portion')} ready</p></header>
      <section className="banner col"><h2>Eaten today</h2><b className="big" role="status">{meals ? macros(e) : 'Nothing logged yet'}</b></section>
      {live.map((b) => {
        const left = daysUntil(b.fridgeBy)
        return <section key={b.id} className="card pad stack tight">
          <div className="row between start"><div><h2 className="tape">{b.name}</h2><p className="soft">{macros(b.n)}<br />
            {b.fridge === 0 ? `Made ${sayDay(b.cookedOn)}` : left < 0 ? <span className="soon">Past its fridge date, {sayDay(b.fridgeBy)}</span> : left <= 1 ? <span className="soon">Eat by {sayDay(b.fridgeBy)}</span> : `Fridge ones by ${sayDay(b.fridgeBy)}`}</p></div>
            <button type="button" className="plain" aria-label={`More for ${b.name}`} onClick={() => setOpen(b.id)}><Box id={b.recipeId} width={62} /><span className="link">More</span></button></div>
          <div className="row between"><div className="row counts"><span><b>{b.fridge}</b> fridge</span><span><b>{b.freezer}</b> freezer</span></div>
            {b.fridge > 0 ? <button type="button" className="btn small" onClick={() => eat(b)}>Ate one</button> : <button type="button" className="btn ghost small" onClick={() => { void thawOne(b.id); toast('Moved one to the fridge to thaw') }}>Thaw one</button>}</div>
        </section>
      })}
      {!live.length && <section className="card pad stack"><h2>No meals prepped</h2><p>Cook a recipe and tap Finish cooking. The portions show up here with their real nutrition.</p><a className="btn" href="#/">See recipes</a></section>}
      {live.length > 0 && <a className="btn ghost" href="#/plan">Plan your week</a>}
      {chosen && <Sheet title={chosen.name} close={() => setOpen(null)}>
        <p className="soft">{num(chosen.n[0])} kcal, {num(chosen.n[1])} g protein, {num(chosen.n[2])} g carbs and {num(chosen.n[3])} g fat per portion. Made {sayDay(chosen.cookedOn)}.</p>
        <button type="button" className="btn ghost" disabled={!chosen.freezer} onClick={() => thawOne(chosen.id)}>Move one to the fridge ({chosen.freezer} in freezer)</button>
        <button type="button" className="btn ghost" disabled={!chosen.fridge} onClick={() => freezeOne(chosen.id)}>Move one to the freezer ({chosen.fridge} in fridge)</button>
        <button type="button" className="btn danger" onClick={async () => {
          const plans = await db.plans.where('batchId').equals(chosen.id).filter((p) => !p.eaten).toArray()
          setOpen(null); await deleteBatch(chosen.id)
          toast(`${chosen.name} removed`, () => { void db.batches.put(chosen); void db.plans.bulkPut(plans) })
        }}>Throw out what’s left</button>
      </Sheet>}
    </main>
  )
}
