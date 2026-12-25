import Dexie, { type DBCore, type DBCoreTable, type Table } from 'dexie'
import foodsJson from './data/foods.json'
import { addDays, today } from './lib/dates'
import { add, times, ZERO } from './lib/nutrition'
import { take, type Shelf, type Used } from './lib/pantry'
import type { Batch, Eaten, Food, ListExtra, ListRecipe, Lot, Meal, Place, Plan, Product, Recipe } from './lib/types'

/** The tables that are backed up and synced. */
const TABLES = ['foods', 'products', 'recipes', 'lots', 'listRecipes', 'listExtras', 'cart', 'batches', 'eaten', 'plans'] as const
type Kind = (typeof TABLES)[number]
const isKind = (name: string): name is Kind => (TABLES as readonly string[]).includes(name)

/** When a row last changed. `dirty` is 1 until the server has it. A row that is gone from its table was deleted. */
interface Mark { kind: Kind; id: string; changedAt: number; dirty: 0 | 1 }

class PantryDB extends Dexie {
  foods!: Table<Food, string>
  products!: Table<Product, string>
  recipes!: Table<Recipe, string>
  lots!: Table<Lot, string>
  listRecipes!: Table<ListRecipe, string>
  listExtras!: Table<ListExtra, string>
  cart!: Table<{ foodId: string }, string>
  batches!: Table<Batch, string>
  eaten!: Table<Eaten, string>
  plans!: Table<Plan, string>
  marks!: Table<Mark, [Kind, string]>
  meta!: Table<{ key: string; value: string | number }, string>

  constructor() {
    super('meal-prep-pantry')
    this.version(1).stores({
      foods: 'id', products: 'barcode', recipes: 'id', lots: 'id, foodId', listRecipes: 'recipeId',
      listExtras: 'id', cart: 'foodId', batches: 'id', eaten: 'id, on', plans: 'id, batchId, date',
    })
    this.version(2).stores({ marks: '[kind+id], dirty', meta: 'key' }).upgrade(async (tx) => {
      const changedAt = Date.now()
      for (const kind of TABLES) {
        const table = tx.table(kind)
        const rows = kind === 'foods' ? await table.filter((f: Food) => !!f.mine || !!f.staple !== !!BUILT_IN.get(f.id)?.staple).primaryKeys() : await table.toCollection().primaryKeys()
        await tx.table('marks').bulkPut(rows.map((id) => ({ kind, id: String(id), changedAt, dirty: 1 })))
      }
    })
    this.use({ stack: 'dbcore', name: 'marks', create: track })
  }
}
const BUILT_IN = new Map((foodsJson as unknown as Food[]).map((f) => [f.id, f]))

/** Transactions whose changes don't need sending, because they came from the server or from the app itself. */
const quiet = new WeakSet<object>()
const hush = () => { quiet.add(Dexie.currentTransaction.idbtrans) }
let changed = () => {}
export const onLocalChange = (f: () => void) => { changed = f }

/** Marks every row that is written or deleted, whichever screen does it, in the same transaction as the change. */
function track(core: DBCore): DBCore {
  const mark = (table: DBCoreTable, kind: Kind): DBCoreTable['mutate'] => (req) => {
    if (quiet.has(req.trans)) return table.mutate(req)
    const { trans } = req
    const marks = core.table('marks')
    const { primaryKey } = table.schema
    const gone = req.type === 'deleteRange'
      ? table.query({ trans, values: false, limit: Infinity, query: { index: primaryKey, range: req.range } }).then((r) => r.result as string[])
      : Promise.resolve(req.type === 'delete' ? req.keys as string[] : req.values.map((v, i) => (req.keys?.[i] ?? primaryKey.extractKey!(v)) as string))
    return gone.then((ids) => marks.getMany({ trans, keys: ids.map((id) => [kind, id]) }).then((old: (Mark | undefined)[]) => {
      // Always later than the last change, even if this device's clock is behind the other one's.
      const now = Date.now()
      return marks.mutate({ type: 'put', trans, values: ids.map((id, i) => ({ kind, id, changedAt: Math.max(now, (old[i]?.changedAt ?? 0) + 1), dirty: 1 })) })
    })).then(() => table.mutate(req)).then((res) => { changed(); return res })
  }
  return {
    ...core,
    transaction: (stores, mode, options) => core.transaction(mode === 'readwrite' && stores.some(isKind) && !stores.includes('marks') ? [...stores, 'marks'] : stores, mode, options),
    table: (name) => { const table = core.table(name); return isKind(name) ? { ...table, mutate: mark(table, name) } : table },
  }
}

export const db = new PantryDB()
export const newId = () => crypto.randomUUID()

/** Adds the built-in foods, and refreshes them after an app update without touching Trevor's own. */
export const loadFoods = () => db.transaction('rw', db.foods, async () => {
  const old = new Map((await db.foods.toArray()).map((f) => [f.id, f]))
  hush()
  await db.foods.bulkPut([...BUILT_IN.values()].filter((f) => !old.get(f.id)?.mine)
    .map((f) => { const staple = old.get(f.id)?.staple ?? f.staple; return staple === undefined ? f : { ...f, staple } })
    .filter((f) => JSON.stringify(f) !== JSON.stringify(old.get(f.id))))
})

// Syncing. The latest change to a row wins, and a deletion counts as a change.

export interface Change { kind: string; id: string; data: unknown; changed_at: number }
const everything = () => [...TABLES.map((t) => db.table(t)), db.marks, db.meta]

/** Links this device's data to an account. Data from before, or from another account, is all sent to the new one. */
export const claimFor = (userId: string) => db.transaction('rw', db.marks, db.meta, async () => {
  if ((await db.meta.get('user'))?.value === userId) return
  await db.marks.toCollection().modify({ dirty: 1 })
  await db.meta.bulkPut([{ key: 'user', value: userId }, { key: 'cursor', value: 0 }])
})
/** The newest change this device has from the server. */
export const cursor = async () => Number((await db.meta.get('cursor'))?.value ?? 0)

export const applyChanges = (rows: (Change & { version: number })[]) => db.transaction('rw', everything(), async () => {
  hush()
  const known = rows.filter((r) => isKind(r.kind))
  const marks = await db.marks.bulkGet(known.map((r) => [r.kind as Kind, r.id]))
  for (const [i, r] of known.entries()) {
    if (r.changed_at <= (marks[i]?.changedAt ?? 0)) continue
    if (r.data === null) await db.table(r.kind).delete(r.id)
    else await db.table(r.kind).put(r.data)
    await db.marks.put({ kind: r.kind as Kind, id: r.id, changedAt: r.changed_at, dirty: 0 })
  }
  if (rows.length) await db.meta.put({ key: 'cursor', value: rows[rows.length - 1].version })
})

export const unsent = (limit: number) => db.transaction('r', everything(), async () => {
  const marks = await db.marks.where('dirty').equals(1).limit(limit).toArray()
  return Promise.all(marks.map(async ({ kind, id, changedAt }): Promise<Change> =>
    ({ kind, id, data: (await db.table(kind).get(id)) ?? null, changed_at: changedAt })))
})
/** Anything that changed again while it was being sent stays marked. */
export const markSent = (sent: Change[]) => db.transaction('rw', db.marks, async () => {
  const marks = await db.marks.bulkGet(sent.map((c) => [c.kind as Kind, c.id]))
  await db.marks.bulkPut(marks.flatMap((m, i) => (m && m.changedAt === sent[i].changed_at ? [{ ...m, dirty: 0 as const }] : [])))
})

export async function saveRecipe(r: Recipe) { await db.recipes.put(r) }
export const deleteRecipe = (id: string) =>
  db.transaction('rw', db.recipes, db.listRecipes, async () => { await db.recipes.delete(id); await db.listRecipes.delete(id) })

export interface NewLot { foodId: string; grams: number; place: Place; barcode?: string; bestBefore?: string }
export const addLot = (x: NewLot) => db.transaction('rw', db.lots, db.cart, db.foods, async () => {
  const on = today()
  if ((await db.foods.get(x.foodId))?.staple) {
    await db.lots.where('foodId').equals(x.foodId).delete()
    await db.lots.add({ id: newId(), ...x, grams: 0, level: 'have', addedOn: on, addedGrams: 0, addedAt: Date.now() })
    await db.cart.delete(x.foodId)
    return
  }
  const same = await db.lots.where('foodId').equals(x.foodId)
    .filter((l) => l.place === x.place && l.barcode === x.barcode && l.bestBefore === x.bestBefore).first()
  if (same) await db.lots.update(same.id, { grams: same.grams + x.grams, addedOn: on, addedGrams: (same.addedOn === on ? same.addedGrams : 0) + x.grams })
  else await db.lots.add({ id: newId(), ...x, addedOn: on, addedGrams: x.grams, addedAt: Date.now() })
  await db.cart.delete(x.foodId)
})

/** Switches a food between grams and "have / running low". What was in the pantry is kept as far as it can be. */
export const setStaple = (food: Food, staple: boolean, grams = 0) => db.transaction('rw', db.foods, db.lots, async () => {
  await db.foods.update(food.id, { staple })
  await db.lots.where('foodId').equals(food.id).modify((l) => {
    if (staple) { l.level = 'have'; l.grams = 0; l.addedGrams = 0 } else { delete l.level; l.grams = grams }
  })
})

/** Leftovers keep 3 to 4 days in the fridge (USDA), so 4 is the latest. */
export const FRIDGE_DAYS = 4

export const finishCooking = (recipe: Recipe, used: Used[], fridge: number, freezer: number, shelf: Omit<Shelf, 'lots'>) =>
  db.transaction('rw', db.lots, db.batches, db.listRecipes, async () => {
    // Read the pantry again here, so the amounts taken match what is really there.
    const now: Shelf = { ...shelf, lots: await db.lots.toArray() }
    let sum = ZERO
    for (const u of used) {
      const t = take(u, now)
      sum = add(sum, t.n)
      for (const { lot, grams } of t.takes) {
        if (lot.level) continue
        const left = lot.grams - grams
        if (left < 1) await db.lots.delete(lot.id)
        else await db.lots.update(lot.id, { grams: left })
      }
    }
    const on = today()
    const batch: Batch = {
      id: newId(), recipeId: recipe.id, name: recipe.name, n: times(sum, 1 / (fridge + freezer)),
      fridge, freezer, cookedOn: on, fridgeBy: addDays(on, FRIDGE_DAYS),
    }
    await db.batches.add(batch)
    await db.listRecipes.delete(recipe.id)
    return batch
  })

/** Logs one portion. Returns a function that takes it back. */
export async function eatOne(batchId: string) {
  const undo = await db.transaction('rw', db.batches, db.eaten, db.plans, async () => {
    const b = await db.batches.get(batchId)
    if (!b || b.fridge < 1) return null
    const on = today()
    const slot = (await db.plans.where('batchId').equals(batchId).filter((p) => !p.eaten && p.date === on).first())?.id
    const e: Eaten = { id: newId(), batchId, name: b.name, n: b.n, on, slot }
    await db.batches.update(batchId, { fridge: b.fridge - 1 })
    await db.eaten.add(e)
    if (slot) await db.plans.update(slot, { eaten: true })
    return e
  })
  return undo && (() => db.transaction('rw', db.batches, db.eaten, db.plans, async () => {
    const b = await db.batches.get(batchId)
    if (b) await db.batches.update(batchId, { fridge: b.fridge + 1 })
    await db.eaten.delete(undo.id)
    if (undo.slot) await db.plans.update(undo.slot, { eaten: false })
  }))
}

export const thawOne = (batchId: string) => db.transaction('rw', db.batches, async () => {
  const b = await db.batches.get(batchId)
  if (!b || b.freezer < 1) return
  await db.batches.update(batchId, { freezer: b.freezer - 1, fridge: b.fridge + 1, ...(b.fridge === 0 && { fridgeBy: addDays(today(), FRIDGE_DAYS) }) })
})
export const freezeOne = (batchId: string) => db.transaction('rw', db.batches, async () => {
  const b = await db.batches.get(batchId)
  if (b && b.fridge > 0) await db.batches.update(batchId, { fridge: b.fridge - 1, freezer: b.freezer + 1 })
})
export const deleteBatch = (id: string) => db.transaction('rw', db.batches, db.plans, async () => {
  await db.batches.delete(id)
  await db.plans.where('batchId').equals(id).filter((p) => !p.eaten).delete()
})

export const planMeal = (date: string, meal: Meal, b: Batch) =>
  db.plans.put({ id: `${date} ${meal}`, date, meal, batchId: b.id, name: b.name, kcal: b.n[0], eaten: false })

export async function backup() {
  const data: Record<string, unknown[]> = {}
  for (const t of TABLES) data[t] = await db.table(t).toArray()
  // Built-in foods are kept too, because Trevor can change how they are tracked.
  return JSON.stringify({ app: 'meal-prep-pantry', version: 1, savedAt: new Date().toISOString(), data })
}
export async function restore(json: string) {
  const file = JSON.parse(json)
  if (file?.app !== 'meal-prep-pantry' || file.version !== 1 || TABLES.some((t) => !Array.isArray(file.data?.[t]))) throw new Error('not a backup')
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) { await db.table(t).clear(); await db.table(t).bulkPut(file.data[t]) }
    await loadFoods()
  })
}
