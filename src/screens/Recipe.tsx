import { useData } from '../data'
import { db, saveRecipe } from '../db'
import { buyAmount, num, plural, sayAmount } from '../lib/format'
import { portionNutrition, scale, shortfall } from '../lib/pantry'
import type { Recipe as R } from '../lib/types'
import { go } from '../router'
import { Back, Box, Macros, Stepper, toast } from '../ui/parts'

export function Recipe({ r }: { r: R }) {
  const d = useData()
  const p = r.prep
  const needs = shortfall(scale(r, p), d.lots)
  const n = portionNutrition(r, p, d)
  const buy = needs.filter((x) => x.buy).length
  const asks = r.items.filter((i) => i.ask).length
  const listed = d.listRecipes.find((l) => l.recipeId === r.id)
  const addToList = async () => {
    await db.listRecipes.put({ recipeId: r.id, portions: p })
    toast(`${plural(p, 'portion')} on your grocery list`)
    go('/groceries')
  }
  return (
    <main>
      <div className="row between"><Back to="/">Recipes</Back><a className="link" href={`#/recipe/${r.id}/edit`}>Edit</a></div>
      <div className="row title"><Box id={r.id} width={104} /><div><h1>{r.name}</h1>{r.source && /^https?:/.test(r.source) && <a className="link" href={r.source} target="_blank" rel="noreferrer">{new URL(r.source).hostname.replace(/^www\./, '')}</a>}</div></div>
      {asks > 0 && <a className="note warn" href={`#/recipe/${r.id}/edit`}><b>{plural(asks, 'ingredient')} to check.</b> Until then, the nutrition and grocery list leave {asks === 1 ? 'it' : 'them'} out.</a>}
      <Macros n={n} note={`Per portion. Whole batch: ${num(n[0] * p)} kcal`} />
      <section className="card pad stack">
        <div className="row between"><h2>Portions to prep</h2><Stepper value={p} min={1} max={40} less="Fewer portions" more="More portions" set={(prep) => saveRecipe({ ...r, prep })} /></div>
        <div className="boxes" aria-hidden>{Array.from({ length: p }, (_, i) => <i key={i} />)}</div>
      </section>
      <ul className="card list">
        {needs.map((x) => { const f = d.foods.get(x.foodId); return (
          <li key={x.foodId}><span className="grow">{f?.name ?? 'Missing food'}</span><b>{x.need ? sayAmount(x.need, f) : 'To taste'}</b><span className={x.buy ? 'tag buy' : 'tag'}>{!x.buy ? 'Have it' : f?.staple ? (d.lots.some((l) => l.foodId === x.foodId) ? 'Running low' : 'Buy') : `Buy ${buyAmount(x.buy, f?.unit === 'can' ? f : undefined)}`}</span></li>
        ) })}
      </ul>
      <div className="actions">
        {buy > 0 || listed
          ? <button type="button" className="btn" onClick={addToList}>{listed ? (listed.portions === p ? 'See grocery list' : `Change list to ${p}`) : `Add ${buy} to groceries`}</button>
          : null}
        <a className={buy || listed ? 'btn ghost' : 'btn'} href={`#/cook/${r.id}`}>Start cooking</a>
      </div>
    </main>
  )
}
