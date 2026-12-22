import { useState } from 'react'
import { fetchRecipe, Told } from '../cloud'
import { useData } from '../data'
import { db, deleteRecipe, newId, saveRecipe } from '../db'
import { parseIngredient, parseRecipe } from '../lib/parse'
import { num, plural } from '../lib/format'
import { times, total } from '../lib/nutrition'
import type { Food, Recipe } from '../lib/types'
import { go } from '../router'
import { useSync } from '../sync'
import { FoodPicker } from '../ui/FoodPicker'
import { Back, NumberBox, Stepper, toast } from '../ui/parts'

interface Row { key: string; text: string; foodId: string | null; grams: number | null; choices: Food[] }
interface Draft { name: string; portions: number; guessed: boolean; rows: Row[]; steps: string; source?: string }

export function AddRecipe() {
  const { foods, recipes } = useData()
  const [text, setText] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [url, setUrl] = useState('')
  const [fetching, setFetching] = useState(false)
  const [problem, setProblem] = useState('')
  const signedIn = !!useSync().email
  const fromLink = async () => {
    setFetching(true); setProblem('')
    try {
      const [page, { readFields }] = await Promise.all([fetchRecipe(url.trim()), import('../lib/flavorish')])
      const r = readFields(page.recipe)
      if (!r) throw new Told('No recipe was found on that page. Copy the recipe from the page and paste it below.')
      const all = [...foods.values()]
      setDraft({ name: r.name, portions: r.portions ?? 4, guessed: !r.portions, steps: r.steps.join('\n'), rows: r.items.map((i) => row(parseIngredient(i, all))), source: page.url })
    } catch (e) { setProblem(e instanceof Told ? e.message : 'That page couldn’t be read. Paste the recipe below instead.') }
    setFetching(false)
  }
  const zip = async (file?: File) => {
    if (!file) return
    setBusy(true)
    try {
      const { readZip } = await import('../lib/flavorish')
      const found = readZip(new Uint8Array(await file.arrayBuffer()), [...foods.values()])
      const fresh = found.filter((r) => !recipes.has(r.id))
      if (!found.length) toast('No recipes found in that ZIP')
      else {
        await db.recipes.bulkPut(fresh)
        toast(fresh.length ? `${plural(fresh.length, 'recipe')} added` : 'Those recipes are already here')
        go('/')
      }
    } catch { toast('That file couldn’t be read. Choose the ZIP from Flavorish without unpacking it.') }
    setBusy(false)
  }
  if (draft) return <Editor start={draft} back={() => setDraft(null)} />
  const read = () => {
    const r = parseRecipe(text, [...foods.values()])
    setDraft({ name: r.name, portions: r.portions || 4, guessed: !r.portions, steps: r.steps.join('\n'), rows: r.items.map((i) => row(i)) })
  }
  return (
    <main>
      <Back to="/">Recipes</Back>
      <h1>Add a recipe</h1>
      {signedIn ? (
        <form className="stack tight" onSubmit={(e) => { e.preventDefault(); void fromLink() }}>
          <label className="lab">Link to a recipe<input className="field" inputMode="url" autoCapitalize="none" autoCorrect="off" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" /></label>
          <button className="btn" disabled={!url.trim() || fetching}>{fetching ? 'Getting the recipe' : 'Get recipe'}</button>
          {problem && <p className="note warn" role="alert">{problem}</p>}
        </form>
      ) : <a className="banner" href="#/settings"><span><b>Import from a link</b>Sign in first, and your devices stay in sync too</span><b>Sign in</b></a>}
      <label className="lab">Or paste the recipe
        <textarea className="field" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Chicken burrito bowls\nServes 4\n\nIngredients\n600 g chicken thighs\n1⅓ cups rice\n\nMethod\nRinse the rice, then simmer it covered.'} />
      </label>
      <p className="soft">From a photo or cookbook, hold your finger on the words in the Photos or Camera app and tap Copy.</p>
      <button type="button" className="btn" disabled={!text.trim()} onClick={read}>Read recipe</button>
      <button type="button" className="btn ghost" onClick={() => setDraft({ name: '', portions: 4, guessed: false, rows: [], steps: '' })}>Type it in myself</button>
      <section className="card pad stack push"><h2>Coming from Flavorish?</h2><p>In Flavorish, open the Account tab, tap Export recipes, and save the ZIP. Then choose it here.</p>
        <label className="btn ghost">{busy ? 'Reading the ZIP' : 'Choose the Flavorish ZIP'}<input type="file" accept=".zip,application/zip" className="hide" disabled={busy} onChange={(e) => { void zip(e.target.files?.[0]); e.target.value = '' }} /></label></section>
    </main>
  )
}

const row = (i: ReturnType<typeof parseIngredient>): Row =>
  ({ key: newId(), text: i.text, foodId: i.matches.length === 1 ? i.matches[0].id : null, grams: i.grams, choices: i.matches.length > 1 ? i.matches : [] })

export function EditRecipe({ r }: { r: Recipe }) {
  const all = [...useData().foods.values()]
  return <Editor old={r} start={{ name: r.name, portions: r.portions, guessed: false, source: r.source, steps: r.steps.join('\n'), rows: r.items.map((i) => (i.ask ? row(parseIngredient(i.text, all)) : { key: newId(), text: i.text, foodId: i.foodId, grams: i.grams, choices: [] })) }} />
}

function Editor({ start, old, back }: { start: Draft; old?: Recipe; back?: () => void }) {
  const { foods } = useData()
  const all = [...foods.values()]
  const [d, setD] = useState(start)
  const [line, setLine] = useState('')
  const [picking, setPicking] = useState<string | null>(null)
  const change = (key: string, x: Partial<Row>) => setD((v) => ({ ...v, rows: v.rows.map((r) => (r.key === key ? { ...r, ...x } : r)) }))
  /** Choosing another food can change what "1 cup" weighs, so the grams are worked out again. */
  const choose = (r: Row, f: Food) => change(r.key, { foodId: f.id, choices: r.choices.includes(f) ? r.choices : [], grams: (r.text ? parseIngredient(r.text, [{ ...f, names: [r.text] }]).grams : null) ?? r.grams })
  const addLine = () => {
    if (!line.trim()) return
    const parsed = row(parseIngredient(line, all))
    setD((v) => ({ ...v, rows: [...v.rows, parsed] })); setLine('')
  }
  const open = d.rows.filter((r) => !r.foodId || r.grams === null)
  const kcal = times(total(d.rows.map((r) => ({ n: foods.get(r.foodId ?? '')?.n ?? [0, 0, 0, 0], grams: r.grams ?? 0 }))), 1 / d.portions)[0]
  const ok = d.name.trim() && d.rows.length > 0 && !open.length
  const save = async () => {
    const id = old?.id ?? newId()
    await saveRecipe({
      id, name: d.name.trim(), portions: d.portions, prep: old?.prep ?? d.portions, createdAt: old?.createdAt ?? Date.now(),
      items: d.rows.map((r) => ({ foodId: r.foodId!, grams: r.grams!, text: r.text })), steps: d.steps.split('\n').map((s) => s.trim()).filter(Boolean),
      ...(d.source && { source: d.source }),
    })
    toast('Recipe saved'); go(`/recipe/${id}`, true)
  }
  const remove = async () => {
    if (!old) return
    await deleteRecipe(old.id); go('/', true)
    toast(`${old.name} deleted`, () => void saveRecipe(old))
  }
  const current = d.rows.find((r) => r.key === picking)
  return (
    <main>
      {back ? <button type="button" className="back" onClick={back}>Back</button> : <Back to={`/recipe/${old!.id}`}>Recipe</Back>}
      <h1>{old ? 'Edit recipe' : 'Check the recipe'}</h1>
      <label className="lab">Name<input className="field" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></label>
      <section className="card pad row between"><div><h2>Makes</h2><span className="soft">{d.guessed ? 'The recipe didn’t say, so check this' : 'Portions, as written'}</span></div><Stepper value={d.portions} min={1} max={40} less="Fewer portions" more="More portions" set={(portions) => setD({ ...d, portions, guessed: false })} /></section>
      <h2>Ingredients</h2>
      <p className="soft">Everything is stored in grams, so portions and nutrition come from real amounts.</p>
      <div className="stack tight">
        {d.rows.map((r) => {
          const food = foods.get(r.foodId ?? '')
          const ask = !food || r.grams === null
          return (
            <section key={r.key} className={ask ? 'card ing ask' : 'card ing'}>
              {r.text && <p className="soft">{r.text}</p>}
              <div className="row">
                <button type="button" className="food" onClick={() => setPicking(r.key)}>{food?.name ?? (r.choices.length ? 'Which one?' : 'Pick a food')}</button>
                <NumberBox className="g" label={`Grams of ${food?.name ?? r.text}`} value={r.grams} set={(grams) => change(r.key, { grams })} /><span>g</span>
                <button type="button" className="x" aria-label={`Remove ${food?.name ?? r.text}`} onClick={() => setD({ ...d, rows: d.rows.filter((x) => x.key !== r.key) })}>×</button>
              </div>
              {r.choices.length > 0 && <div className="chips">{r.choices.map((c) => <button type="button" key={c.id} aria-pressed={c.id === r.foodId} onClick={() => choose(r, c)}>{c.name}{r.grams ? `, ${num((c.n[0] * r.grams) / 100)} kcal` : ''}</button>)}</div>}
              {food && r.grams === null && <p>How many grams is that? The text doesn’t give a weight.</p>}
            </section>
          )
        })}
      </div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); addLine() }}>
        <input className="field grow" aria-label="Add an ingredient" placeholder="Add one, such as 2 cups rice" value={line} onChange={(e) => setLine(e.target.value)} /><button className="btn ghost small">Add</button>
      </form>
      <label className="lab">Steps, one per line<textarea className="field" rows={7} value={d.steps} onChange={(e) => setD({ ...d, steps: e.target.value })} /></label>
      <p className="soft center">{open.length ? `${open.length} ${open.length === 1 ? 'ingredient needs' : 'ingredients need'} an answer, marked in yellow` : d.rows.length ? `${num(kcal)} kcal per portion` : 'Add at least one ingredient'}</p>
      <button type="button" className="btn" disabled={!ok} onClick={save}>Save recipe</button>
      {old && <button type="button" className="btn danger" onClick={remove}>Delete recipe</button>}
      {current && <FoodPicker start={current.foodId ? '' : guess(current.text)} close={() => setPicking(null)} pick={(f) => { choose(current, f); setPicking(null) }} />}
    </main>
  )
}

/** The words of an ingredient line worth searching for, without amounts and units. */
const guess = (text: string) =>
  text.replace(/\([^)]*\)/g, ' ').split(',')[0].replace(/[\d½⅓⅔¼¾⅛./]+/g, ' ').replace(/\b(cups?|tbsps?|tsps?|tablespoons?|teaspoons?|g|kg|ml|l|oz|lbs?|cans?|cloves?|slices?|jars?|packages?|of)\b/gi, ' ').replace(/\s+/g, ' ').trim()
