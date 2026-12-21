import { useMemo, useState } from 'react'
import { useData } from '../data'
import { saveRecipe } from '../db'
import { addDays, monday, today } from '../lib/dates'
import { macros } from '../lib/format'
import { ALWAYS_THERE, portionNutrition, scale, shortfall } from '../lib/pantry'
import { SAMPLE } from '../data/sample'
import { Box, Chips, Gear } from '../ui/parts'

const FILTERS = ['All', 'High protein', 'Can make now'] as const
/** Grams of protein per portion that counts as high. */
const HIGH_PROTEIN = 30

export function Recipes() {
  const d = useData()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All')
  const cards = useMemo(() => [...d.recipes.values()].map((r) => {
    const needs = shortfall(scale(r, r.prep), d.lots).filter((n) => n.need > 0 && !ALWAYS_THERE.has(n.foodId))
    return { r, n: portionNutrition(r, r.prep, d), all: needs.length, have: needs.filter((n) => !n.buy).length, text: `${r.name} ${r.items.map((i) => d.foods.get(i.foodId)?.name).join(' ')}`.toLowerCase() }
  }), [d])
  const shown = cards.filter((c) => c.text.includes(q.trim().toLowerCase()) && (filter === 'All' || (filter === 'High protein' ? c.n[1] >= HIGH_PROTEIN : c.have === c.all && !c.r.items.some((i) => i.ask))))
  const week = monday(today())
  const planned = d.plans.filter((p) => p.date >= week && p.date < addDays(week, 7)).length

  return (
    <main>
      <header className="top"><h1>Recipes</h1><div className="row"><a className="icon" href="#/settings" aria-label="Settings and backup"><Gear /></a><a className="btn small" href="#/import">Add recipe</a></div></header>
      {cards.length === 0 ? (
        <section className="card pad stack">
          <div className="center"><Box id="start" width={120} /></div>
          <h2>Add your first recipe</h2>
          <p>Paste one from a website or type your own. The app works out the grams, the nutrition and what you need to buy.</p>
          <a className="btn" href="#/import">Add a recipe</a>
          <button type="button" className="btn ghost" onClick={() => saveRecipe({ ...SAMPLE, createdAt: Date.now() })}>Try it with burrito bowls</button>
        </section>
      ) : <>
        <input className="field" aria-label="Search recipes" placeholder="Search recipes or ingredients" value={q} onChange={(e) => setQ(e.target.value)} />
        <Chips label="Filter recipes" options={FILTERS} value={filter} set={setFilter} />
        <p className="soft">Nutrition is per portion</p>
        <div className="grid">
          {shown.map(({ r, n, all, have }) => (
            <a key={r.id} className="card recipe" href={`#/recipe/${r.id}`}>
              <div className="pic"><Box id={r.id} /></div>
              <div><b>{r.name}</b><span>{macros(n)}</span><span className="blue">{r.items.some((i) => i.ask) ? 'Needs a check' : have === all ? `All ${all} in pantry` : `${have} of ${all} in pantry`}</span></div>
            </a>
          ))}
        </div>
        {!shown.length && <p>No recipes match. Clear the search or add one.</p>}
      </>}
      <a className="banner push" href="#/plan"><span><b>Weekly plan</b>{planned} of 21 meals planned</span><b>Open</b></a>
    </main>
  )
}
