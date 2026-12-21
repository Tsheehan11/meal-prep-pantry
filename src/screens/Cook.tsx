import { useEffect, useState } from 'react'
import { useData } from '../data'
import { finishCooking } from '../db'
import { grams, plural } from '../lib/format'
import { times, total } from '../lib/nutrition'
import { ALWAYS_THERE, combine, have, scale, take } from '../lib/pantry'
import { mentions } from '../lib/parse'
import type { Recipe } from '../lib/types'
import { go } from '../router'
import { Back, Macros, NumberBox, Stepper, toast } from '../ui/parts'

/** Keeps the screen on while cooking, where the phone allows it. */
function useScreenOn() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined
    let live = true
    const ask = () => { if (!document.hidden) navigator.wakeLock?.request('screen').then((l) => { if (live) lock = l; else void l.release() }, () => {}) }
    ask()
    document.addEventListener('visibilitychange', ask)
    return () => { live = false; document.removeEventListener('visibilitychange', ask); void lock?.release() }
  }, [])
}

export function Cook({ r, step }: { r: Recipe; step: number }) {
  const { foods } = useData()
  useScreenOn()
  const items = combine(scale(r, r.prep)).filter((i) => i.grams > 0).map((i) => ({ ...i, food: foods.get(i.foodId) }))
  const steps = r.steps.length ? r.steps : ['Cook the recipe your usual way.']
  const s = Math.min(Math.max(step, 0), steps.length - 1)
  // An amount is shown at the first step that uses it, so nothing goes in twice.
  const first = new Map(items.map((i) => [i.foodId, i.food ? steps.findIndex((t) => mentions(t, i.food!)) : -1]))
  const now = r.steps.length ? items.filter((i) => first.get(i.foodId) === s) : items
  const other = items.filter((i) => !now.includes(i))
  const to = (n: number) => go(`/cook/${r.id}?step=${n}`, true)
  return (
    <main className="cook">
      <Back to={`/recipe/${r.id}`}>Recipe</Back>
      <div className="row between"><b>{r.name}</b><span className="soft">{plural(r.prep, 'portion')}</span></div>
      <div className="dots" aria-hidden>{steps.map((_, i) => <i key={i} className={i <= s ? 'on' : ''} />)}</div>
      <div aria-live="polite" className="stack"><p className="blue">Step {s + 1} of {steps.length}</p><h1>{steps[s]}</h1></div>
      <section className="card pad push amounts">
        {now.length > 0 && <><h2>For this step</h2>{now.map((i) => <div key={i.foodId}><span>{i.food?.name}</span><b>{grams(i.grams)}</b></div>)}</>}
        {other.length > 0 && <details><summary>{now.length ? 'Other ingredients' : 'All ingredients'}</summary>{other.map((i) => <div key={i.foodId}><span>{i.food?.name}</span><b>{grams(i.grams)}</b></div>)}</details>}
      </section>
      <div className="actions"><button type="button" className="btn ghost" disabled={s === 0} onClick={() => to(s - 1)}>Back</button>
        {s < steps.length - 1 ? <button type="button" className="btn" onClick={() => to(s + 1)}>Next step</button> : <a className="btn" href={`#/finish/${r.id}`}>Finish cooking</a>}</div>
    </main>
  )
}

export function Finish({ r }: { r: Recipe }) {
  const d = useData()
  const [used, setUsed] = useState(() => combine(scale(r, r.prep)).filter((i) => i.grams > 0 && !ALWAYS_THERE.has(i.foodId)).map((i) => ({ foodId: i.foodId, grams: Math.round(i.grams * 10) / 10 as number | null })))
  const [made, setMade] = useState(r.prep)
  // More than 4 portions rarely get eaten within the 4 days they keep in the fridge.
  const [frozen, setFrozen] = useState(Math.max(0, r.prep - 4))
  const [busy, setBusy] = useState(false)
  const amounts = used.map((u) => ({ foodId: u.foodId, grams: u.grams ?? 0 }))
  const n = times(total(amounts.map((u) => ({ n: take(u, d).n, grams: 100 }))), 1 / made)
  const save = async () => {
    setBusy(true)
    try { await finishCooking(r, amounts, made - frozen, frozen, { foods: d.foods, products: d.products }) }
    catch { setBusy(false); return toast('That didn’t save. Nothing was changed, so try again.') }
    toast(`${plural(made, 'portion')} saved, and your pantry is updated`)
    go('/prepped', true)
  }
  return (
    <main>
      <Back to={`/cook/${r.id}?step=${Math.max(0, r.steps.length - 1)}`}>Cooking</Back>
      <h1>What did you use?</h1>
      <p className="soft">Change anything that was different. Your pantry and the nutrition follow.</p>
      <div className="card form">{used.map((u, i) => {
        const food = d.foods.get(u.foodId), left = have(d.lots, u.foodId) - (u.grams ?? 0)
        return <label key={u.foodId}><span><b>{food?.name}</b><span className="soft block">{food?.staple ? 'Staple, not counted' : left >= 1 ? `${grams(left)} left in pantry` : left > -1 ? 'None left' : 'More than the pantry had'}</span></span><span className="row"><NumberBox className="g" label={`Grams of ${food?.name}`} value={u.grams} set={(g) => setUsed(used.map((x, j) => (j === i ? { ...x, grams: g } : x)))} /> g</span></label>
      })}</div>
      <Macros n={n} note="Per portion, from what you used" />
      <div className="card form">
        <div><b>Portions made</b><Stepper value={made} min={1} max={60} less="Fewer portions" more="More portions" set={(v) => { setMade(v); setFrozen(Math.min(frozen, v)) }} /></div>
        <div><span><b>Freeze some</b><span className="soft block">{made - frozen} in the fridge</span></span><Stepper value={frozen} max={made} less="Fewer frozen portions" more="More frozen portions" set={setFrozen} /></div>
      </div>
      <button type="button" className="btn" disabled={busy} onClick={save}>Save {plural(made, 'portion')}</button>
    </main>
  )
}
