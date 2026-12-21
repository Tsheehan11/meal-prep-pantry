import Dexie, { type Table } from 'dexie'
import foodsJson from './data/foods.json'
import { addDays, today } from './lib/dates'
import { add, times, ZERO } from './lib/nutrition'
import { take, type Shelf, type Used } from './lib/pantry'
import type { Batch, Eaten, Food, ListExtra, ListRecipe, Lot, Meal, Place, Plan, Product, Recipe } from './lib/types'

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

  constructor() {
    super('meal-prep-pantry')
    this.version(1).stores({
      foods: 'id', products: 'barcode', recipes: 'id', lots: 'id, foodId', listRecipes: 'recipeId',
      listExtras: 'id', cart: 'foodId', batches: 'id', eaten: 'id, on', plans: 'id, batchId, date',
    })
  }
}
export const db = new PantryDB()
export const newId = () => crypto.randomUUID()

/** Adds the built-in foods, and refreshes them after an app update without touching Trevor's own. */
export async function loadFoods() {
  const old = new Map((await db.foods.toArray()).map((f) => [f.id, f]))
  await db.foods.bulkPut((foodsJson as unknown as Food[]).filter((f) => !old.get(f.id)?.mine)
    .map((f) => ({ ...f, staple: old.get(f.id)?.staple ?? f.staple })))
}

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

const TABLES = ['foods', 'products', 'recipes', 'lots', 'listRecipes', 'listExtras', 'cart', 'batches', 'eaten', 'plans'] as const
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
