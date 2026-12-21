import { useState } from 'react'
import { useData } from '../data'
import { addLot, db, newId } from '../db'
import { AISLES } from '../lib/types'
import { boughtGrams, buyAmount, plural, sayAmount } from '../lib/format'
import { groceries } from '../lib/pantry'
import { toast } from '../ui/parts'

export function Groceries() {
  const d = useData()
  const [extra, setExtra] = useState('')
  const lines = groceries(d.listRecipes, d.recipes, d.lots)
  const buy = lines.filter((l) => l.buy)
  const enough = lines.filter((l) => !l.buy).map((l) => d.foods.get(l.foodId)?.name ?? '')
  const left = buy.filter((l) => !d.cart.has(l.foodId)).length + d.listExtras.filter((e) => !e.got).length
  const ticked = buy.filter((l) => d.cart.has(l.foodId))
  const got = d.listExtras.filter((e) => e.got)
  const tick = (id: string) => (d.cart.has(id) ? db.cart.delete(id) : db.cart.put({ foodId: id }))
  const aisles = AISLES.map((a) => ({ a, items: buy.filter((l) => (d.foods.get(l.foodId)?.aisle ?? 'Other') === a) })).filter((x) => x.items.length)
  const putAway = async () => {
    for (const l of ticked) {
      const f = d.foods.get(l.foodId)
      await addLot({ foodId: l.foodId, grams: boughtGrams(l.buy, f), place: f?.place ?? 'Cupboard' })
    }
    await db.listExtras.bulkDelete(got.map((e) => e.id))
    toast(ticked.length ? `${plural(ticked.length, 'item')} added to your pantry` : 'Ticked items cleared')
  }
  const empty = !lines.length && !d.listExtras.length
  return (
    <main>
      <header className="top"><h1>Groceries</h1>{!empty && <span className="soft" role="status">{left ? `${left} left to get` : 'All in the cart'}</span>}</header>
      {d.listRecipes.length > 0 && <div className="chips wrap">{d.listRecipes.map((l) => { const r = d.recipes.get(l.recipeId); return r && (
        <span key={l.recipeId} className="on-list"><a href={`#/recipe/${r.id}`}>{r.name}, {l.portions}</a><button type="button" aria-label={`Take ${r.name} off the list`} onClick={() => { void db.listRecipes.delete(l.recipeId); toast(`${r.name} taken off the list`, () => void db.listRecipes.put(l)) }}>×</button></span>) })}</div>}
      {empty && <section className="card pad stack"><h2>Nothing to buy</h2><p>Open a recipe, choose how many portions to prep, and add what’s missing. Your pantry is taken off first.</p><a className="btn" href="#/">See recipes</a></section>}
      {enough.length > 0 && <p className="note">{enough.length > 3 ? `${enough.slice(0, 3).join('; ')} and ${enough.length - 3} more` : enough.join('; ')}: left off, because you have enough.</p>}
      {aisles.map(({ a, items }) => (
        <section key={a} className="aisle"><h2>{a}</h2><div className="card list">
          {items.map((l) => { const f = d.foods.get(l.foodId); const on = d.cart.has(l.foodId); return (
            <label key={l.foodId} className={on ? 'check on' : 'check'}><input type="checkbox" checked={on} onChange={() => tick(l.foodId)} />
              <span className="grow"><b>{f?.name}</b><span>{f?.staple ? (d.lots.some((x) => x.foodId === l.foodId) ? 'Running low' : `${l.recipes.join(', ')}. Not in your pantry yet`) : l.recipes.join(', ')}{l.have >= 1 ? `. You have ${sayAmount(l.have, f)}, need ${sayAmount(l.need, f)}` : ''}</span></span>{!f?.staple && <strong>{buyAmount(l.buy, f)}</strong>}</label>) })}
        </div></section>
      ))}
      {d.listExtras.length > 0 && <section className="aisle"><h2>Added by you</h2><div className="card list">
        {d.listExtras.map((e) => <label key={e.id} className={e.got ? 'check on' : 'check'}><input type="checkbox" checked={e.got} onChange={() => db.listExtras.update(e.id, { got: !e.got })} /><span className="grow"><b>{e.name}</b></span></label>)}
      </div></section>}
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (extra.trim()) { void db.listExtras.add({ id: newId(), name: extra.trim(), got: false }); setExtra('') } }}>
        <input className="field grow" aria-label="Add something else" placeholder="Add something else" value={extra} onChange={(e) => setExtra(e.target.value)} /><button className="btn ghost small">Add</button>
      </form>
      {!empty && <div className="push stack tight">
        <a className="btn" href="#/scan">Scan groceries into pantry</a>
        {(ticked.length > 0 || got.length > 0) && <><button type="button" className="btn ghost" onClick={putAway}>{ticked.length ? `Put ${ticked.length} ticked away without scanning` : 'Clear ticked items'}</button>{ticked.length > 0 && <p className="soft center">Good for produce and anything else with no barcode.</p>}</>}
      </div>}
    </main>
  )
}
