import { useState } from 'react'
import { useData } from '../data'
import { db, planMeal } from '../db'
import { addDays, monday, sayDay, today, weekday } from '../lib/dates'
import { num } from '../lib/format'
import { portionsLeft, unplanned } from '../lib/pantry'
import { MEALS, type Meal } from '../lib/types'
import { Back, tint, toast } from '../ui/parts'

export function WeekPlan() {
  const d = useData()
  const now = today()
  const [week, setWeek] = useState(monday(now))
  const [chosen, setChosen] = useState<string | null>(null)
  const meals = d.batches.filter((b) => portionsLeft(b) > 0).sort((a, b) => a.fridgeBy.localeCompare(b.fridgeBy))
  const batch = meals.find((b) => b.id === chosen) ?? meals.find((b) => unplanned(b, d.plans, now) > 0) ?? meals[0]
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i))
  const at = (date: string, meal: Meal) => d.plans.find((p) => p.date === date && p.meal === meal)
  const open = days.filter((x) => x >= now).flatMap((x) => MEALS.filter((m) => !at(x, m))).length
  const recipeOf = (batchId: string) => d.batches.find((b) => b.id === batchId)?.recipeId ?? batchId
  const tap = (date: string, meal: Meal) => {
    const p = at(date, meal)
    if (p) { if (!p.eaten) void db.plans.delete(p.id); return }
    if (date < now) return
    if (!batch) return toast('Cook something first, then plan it here')
    if (unplanned(batch, d.plans, now) < 1) return toast(`Every ${batch.name} portion has a day already`)
    void planMeal(date, meal, batch)
  }
  return (
    <main>
      <Back to="/">Recipes</Back>
      <header><h1>Weekly plan</h1><p className="soft">{meals.length ? 'Pick a meal, then tap the days you will eat it.' : 'Prepped meals show up here once you cook a batch.'}</p></header>
      {meals.length > 0 && <div className="meals">{meals.map((b) => <button type="button" key={b.id} aria-pressed={b.id === batch?.id} style={{ background: b.id === batch?.id ? undefined : tint(b.recipeId) }} onClick={() => setChosen(b.id)}><b>{b.name}</b><span>{unplanned(b, d.plans, now)} left</span></button>)}</div>}
      <div className="row between"><button type="button" className="link" onClick={() => setWeek(addDays(week, -7))}>Earlier</button><b>{week === monday(now) ? 'This week' : `Week of ${sayDay(week)}`}</b><button type="button" className="link" onClick={() => setWeek(addDays(week, 7))}>Later</button></div>
      <div className="week">
        <span className="soft">kcal</span><span>Breakfast</span><span>Lunch</span><span>Dinner</span>
        {days.map((x) => { const k = MEALS.reduce((t, m) => t + (at(x, m)?.kcal ?? 0), 0); return [
          <div key={x} className={x === now ? 'day now' : 'day'}><b>{weekday(x)}</b><span>{k ? num(k) : x < now ? '' : 'Open'}</span></div>,
          ...MEALS.map((m) => { const p = at(x, m); return <button type="button" key={x + m} className={p ? (p.eaten ? 'slot full eaten' : 'slot full') : 'slot'} disabled={(!p && x < now) || p?.eaten} style={{ background: p ? tint(recipeOf(p.batchId)) : undefined }} aria-label={`${weekday(x)} ${m}, ${p ? p.name + (p.eaten ? ', eaten' : '') : 'open'}`} onClick={() => tap(x, m)}>{p ? <span>{p.eaten ? '✓ ' : ''}{p.name}</span> : x < now ? '' : '+'}</button> }),
        ] })}
      </div>
      <div className="row between push"><span className="soft">{open} meals still open</span><a className="btn small" href="#/">Prep more</a></div>
    </main>
  )
}
