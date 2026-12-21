import { useEffect, useRef, useState } from 'react'
import { useData } from '../data'
import { addLot, db, newId } from '../db'
import { groceries } from '../lib/pantry'
import { lookUp } from '../lib/openfoodfacts'
import { matchFood } from '../lib/parse'
import { grams, plural } from '../lib/format'
import { PLACES, type Food, type Nutrition, type Place, type Product } from '../lib/types'
import { readCode, startScanner, type Scanner } from '../scanner'
import { FoodPicker } from '../ui/FoodPicker'
import { emptyLabel, LabelFields, labelNutrition, type Label } from '../ui/LabelFields'
import { Chips, Macros, NumberBox, Stepper, toast } from '../ui/parts'

interface Item { barcode: string; name: string; foodId: string | null; packGrams: number | null; n: Nutrition | null; source: Product['source']; news: 'saved' | 'found' | 'unknown' | 'offline' }

export function Scan() {
  const d = useData()
  const video = useRef<HTMLVideoElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const scanner = useRef<Scanner | null>(null)
  const alive = useRef(true)
  const [camera, setCamera] = useState<'off' | 'starting' | 'on'>('off')
  const [light, setLight] = useState(false)
  const [message, setMessage] = useState('')
  const [looking, setLooking] = useState(false)
  const [item, setItem] = useState<Item | null>(null)
  const [typed, setTyped] = useState('')
  const [count, setCount] = useState(0)
  // The camera callback outlives renders, so it reads the newest data from here.
  const latest = useRef(d); latest.current = d

  useEffect(() => { alive.current = true; return () => { alive.current = false; scanner.current?.stop() } }, [])

  const handle = async (barcode: string) => {
    navigator.vibrate?.(60)
    scanner.current?.pause()
    const { products, foods } = latest.current
    const known = products.get(barcode)
    setMessage('')
    if (known) return setItem({ ...known, n: known.n ?? null, news: 'saved' })
    setLooking(true)
    const base: Item = { barcode, name: '', foodId: null, packGrams: null, n: null, source: 'you', news: 'unknown' }
    try {
      const f = await lookUp(barcode)
      const match = f ? matchFood(f.name, [...foods.values()]) : []
      if (alive.current) setItem(f ? { ...base, name: f.name, n: f.n, source: 'openfoodfacts', news: 'found', foodId: match[0]?.id ?? null, packGrams: f.packGrams ?? (match[0]?.unit === 'can' ? match[0].each! : null) } : base)
    } catch { if (alive.current) setItem({ ...base, news: 'offline' }) }
    if (alive.current) setLooking(false)
  }
  const start = async () => {
    if (!navigator.mediaDevices) return setMessage('This browser can’t open the camera here. Type the number or use a photo instead.')
    setCamera('starting'); setMessage('')
    try {
      const s = await startScanner(video.current!, frame.current!, (c) => void handle(c), () => setCamera('off'))
      if (!alive.current) return s.stop()
      scanner.current = s; setCamera('on')
    } catch (e) {
      setCamera('off')
      const name = (e as Error).name
      setMessage(name === 'NotAllowedError' ? 'The camera is blocked. Allow it for this app in your phone’s settings, then try again.' : name === 'NotFoundError' ? 'No camera found. Type the number or use a photo instead.' : 'The camera didn’t start. Try again, or use a photo.')
    }
  }
  const next = (barcode?: string) => { setItem(null); scanner.current?.resume(barcode) }
  const photo = async (file?: File) => {
    if (!file) return
    const code = await readCode(file).catch(() => null)
    if (code) void handle(code)
    else setMessage('No barcode found in that photo. Get the bars sharp and filling most of the picture.')
  }
  const left = groceries(d.listRecipes, d.recipes, d.lots).filter((l) => l.buy).length

  return (
    <main className="scan">
      <h1>Scan groceries</h1>
      <div className="camera">
        <video ref={video} playsInline muted hidden={camera !== 'on'} />
        <div ref={frame} className="frame" hidden={camera !== 'on'} />
        {camera !== 'on' && <button type="button" className="btn" disabled={camera === 'starting'} onClick={start}>{camera === 'starting' ? 'Starting camera' : 'Start camera'}</button>}
        {count > 0 && <span className="count">{count} put away</span>}
        {camera === 'on' && scanner.current?.torch && <button type="button" className="torch" aria-pressed={light} onClick={() => scanner.current!.torch!(!light).then(() => setLight(!light), () => {})}>{light ? 'Light off' : 'Light on'}</button>}
      </div>
      <section className="below stack">
        {item ? <ItemCard key={item.barcode} item={item} done={() => { setCount(count + 1); next(item.barcode) }} skip={() => next(item.barcode)} />
          : looking ? <p role="status">Looking up the product</p>
            : <>
              <p role="status">{message || (camera === 'on' ? 'Hold the bars inside the frame, about 20 cm away.' : 'Scan each item as you put it away. It goes into your pantry and comes off the grocery list.')}</p>
              {left > 0 && <p className="note">{plural(left, 'item')} still on your grocery list. Tick off produce there, since it has no barcode.</p>}
              <form className="row" onSubmit={(e) => { e.preventDefault(); const c = typed.replace(/\D/g, ''); if (c.length >= 8) { setTyped(''); void handle(c) } else setMessage('A barcode number has at least 8 digits.') }}>
                <input className="field grow" inputMode="numeric" aria-label="Barcode number" placeholder="Or type the number" value={typed} onChange={(e) => setTyped(e.target.value)} /><button className="btn ghost small">Find</button>
              </form>
              <label className="btn ghost">Use a photo<input type="file" accept="image/*" className="hide" onChange={(e) => { void photo(e.target.files?.[0]); e.target.value = '' }} /></label>
              {count > 0 && <a className="btn ghost" href="#/pantry">See pantry</a>}
            </>}
      </section>
    </main>
  )
}

function ItemCard({ item, done, skip }: { item: Item; done: () => void; skip: () => void }) {
  const d = useData()
  const [name, setName] = useState(item.name)
  const [foodId, setFoodId] = useState(item.foodId)
  const [pack, setPack] = useState(item.packGrams)
  const [n, setN] = useState(item.n)
  const [label, setLabel] = useState<Label>({ serving: 100, n: item.n ?? [null, null, null, null] })
  const [editLabel, setEditLabel] = useState(!item.n && item.news !== 'saved')
  const [packs, setPacks] = useState(1)
  const [date, setDate] = useState('')
  const food = d.foods.get(foodId ?? '')
  const [place, setPlace] = useState<Place | null>(null)
  const [picking, setPicking] = useState(false)
  const keptIn = place ?? food?.place ?? 'Cupboard'
  const onList = groceries(d.listRecipes, d.recipes, d.lots).some((l) => l.buy && l.foodId === foodId)
  const typed = editLabel ? labelNutrition(label) : n
  const halfLabel = editLabel && !typed && !emptyLabel(label)
  const ok = name.trim() && food && (pack || food.staple) && !halfLabel

  const ownFood = async () => {
    if (!typed) return
    const f: Food = { id: newId(), name: name.trim(), n: typed, aisle: 'Other', place: keptIn, names: [], mine: true }
    await db.foods.put(f); setFoodId(f.id)
  }
  const add = async () => {
    const product: Product = { barcode: item.barcode, name: name.trim(), foodId: food!.id, packGrams: pack ?? 0, source: editLabel || item.source === 'you' ? 'you' : 'openfoodfacts', ...(typed && { n: typed }) }
    await db.products.put(product)
    await addLot({ foodId: food!.id, grams: (pack ?? 0) * packs, place: keptIn, barcode: item.barcode, ...(date && { bestBefore: date }) })
    toast(`${product.name} added to your pantry`)
    done()
  }
  const news = { saved: '', found: 'New item, from Open Food Facts. Check it against the package.', unknown: 'Open Food Facts doesn’t have this one. Fill it in once and the app remembers it.', offline: 'Couldn’t reach Open Food Facts. Fill it in, or skip it and scan again later.' }[item.news]
  return (
    <div className="stack">
      {item.news === 'saved' ? <h2 className="big">{name}</h2> : <label className="lab">Product name<input className="field" value={name} onChange={(e) => setName(e.target.value)} /></label>}
      <p className={onList ? 'blue' : 'soft'}>{onList ? `On your list as ${food!.name.toLowerCase()}. ` : ''}{news}</p>
      <div className="card pad row between"><span><b>Counts as</b><span className="soft block">{food?.name ?? 'So recipes know what this is'}</span></span><button type="button" className="btn ghost small" onClick={() => setPicking(true)}>{food ? 'Change' : 'Pick'}</button></div>
      {!food && name.trim() && typed && <button type="button" className="btn ghost" onClick={ownFood}>Use it as its own food</button>}
      {editLabel ? <><LabelFields label={label} set={setLabel} /><p className="soft">{halfLabel ? 'Fill in every box, or clear them all.' : typed ? '' : `Leave this empty to use typical values${food ? ` for ${food.name.toLowerCase()}` : ''}.`}</p></>
        : <><Macros n={n ?? food?.n ?? [0, 0, 0, 0]} note={n ? `Per 100 g, from ${item.source === 'openfoodfacts' ? 'Open Food Facts' : 'the label'}` : 'Per 100 g, typical values from USDA'} /><button type="button" className="link" onClick={() => { setLabel({ serving: 100, n: n ?? [null, null, null, null] }); setN(null); setEditLabel(true) }}>Correct the label</button></>}
      <div className="card form">
        {food?.staple ? <div><span><b>Staple</b><span className="soft block">Tracked as have or running low, not in grams</span></span></div> : <><label><b>Pack size, g or ml</b><NumberBox className="g" label="Pack size in grams" value={pack} set={setPack} /></label>
        <div><b>Packs{pack ? <span className="soft"> ({grams(pack * packs)})</span> : ''}</b><Stepper value={packs} min={1} less="Fewer packs" more="More packs" set={setPacks} /></div></>}
        <label><b>Best before</b><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      </div>
      <Chips label="Kept in" options={PLACES} value={keptIn} set={setPlace} />
      <button type="button" className="btn" disabled={!ok} onClick={add}>Add to pantry</button>
      <button type="button" className="btn ghost" onClick={skip}>Skip</button>
      {picking && <FoodPicker close={() => setPicking(false)} pick={(f) => { setFoodId(f.id); if (!pack && f.unit === 'can') setPack(f.each!); setPicking(false) }} />}
    </div>
  )
}
