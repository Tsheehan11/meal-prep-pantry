import type { Batch, Eaten, Food, ListRecipe, Lot, Nutrition, Plan, Product, Recipe } from './types'
import { total, times } from './nutrition'

/** Foods that never go on a shopping list and are never missing. */
export const ALWAYS_THERE = new Set(['water'])

export interface Shelf { foods: Map<string, Food>; products: Map<string, Product>; lots: Lot[] }

/** Soonest best-before first, so cooking uses the oldest food up. Undated food goes last. */
export const byDate = (a: Lot, b: Lot) =>
  (a.bestBefore ?? '9999').localeCompare(b.bestBefore ?? '9999') || a.addedAt - b.addedAt

export const have = (lots: Lot[], foodId: string) =>
  ALWAYS_THERE.has(foodId) || lots.some((l) => l.foodId === foodId && l.level === 'have') ? Infinity : lots.reduce((g, l) => g + (l.foodId === foodId ? l.grams : 0), 0)

const EMPTY: Nutrition = [0, 0, 0, 0]
export const lotNutrition = (lot: Lot, s: Shelf): Nutrition =>
  (lot.barcode && s.products.get(lot.barcode)?.n) || s.foods.get(lot.foodId)?.n || EMPTY

export interface Used { foodId: string; grams: number }
export interface Take { lot: Lot; grams: number }

/** Works out which packs an amount comes from, and its real nutrition. */
export function take(used: Used, s: Shelf) {
  const lots = s.lots.filter((l) => l.foodId === used.foodId).sort(byDate)
  const takes: Take[] = []
  let left = used.grams
  for (const lot of lots) {
    if (left <= 0) break
    const g = Math.min(left, lot.grams)
    takes.push({ lot, grams: g })
    left -= g
  }
  const parts = takes.map((t) => ({ n: lotNutrition(t.lot, s), grams: t.grams }))
  if (left > 0) parts.push({ n: lots.length ? lotNutrition(lots[lots.length - 1], s) : s.foods.get(used.foodId)?.n ?? EMPTY, grams: left })
  return { takes, missing: Math.max(0, left), n: total(parts) }
}

/** Puts repeated ingredients together, so the pantry is never counted twice. */
export function combine(items: Used[]): Used[] {
  const sum = new Map<string, number>()
  for (const i of items) sum.set(i.foodId, (sum.get(i.foodId) ?? 0) + i.grams)
  return [...sum].map(([foodId, grams]) => ({ foodId, grams }))
}

export const scale = (recipe: Recipe, portions: number) =>
  recipe.items.filter((i) => !i.ask).map((i) => ({ ...i, grams: (i.grams * portions) / recipe.portions }))

export function portionNutrition(recipe: Recipe, portions: number, s: Shelf): Nutrition {
  const parts = combine(scale(recipe, portions)).map((i) => ({ n: take(i, s).n, grams: 100 }))
  return times(total(parts), 1 / portions)
}

export interface Need { foodId: string; need: number; have: number; buy: number }
/** Being this little short isn't worth a trip to the store. */
const closeEnough = (need: number) => Math.max(0.5, need * 0.05)
export const shortfall = (items: Used[], lots: Lot[]): Need[] =>
  combine(items).map(({ foodId, grams }) => {
    const h = have(lots, foodId)
    const gap = grams - h
    return { foodId, need: grams, have: h, buy: gap > closeEnough(grams) ? gap : 0 }
  })

export interface GroceryLine extends Need { recipes: string[] }
/** Everything on the list, across recipes, compared with the pantry once. */
export function groceries(list: ListRecipe[], recipes: Map<string, Recipe>, lots: Lot[]): GroceryLine[] {
  const items: (Used & { recipe: string })[] = list.flatMap((l) => {
    const r = recipes.get(l.recipeId)
    return r ? scale(r, l.portions).map((i) => ({ foodId: i.foodId, grams: i.grams, recipe: r.name })) : []
  })
  const lines = shortfall(items, lots).filter((n) => n.need > 0 && !ALWAYS_THERE.has(n.foodId))
    .map((n) => ({ ...n, recipes: [...new Set(items.filter((i) => i.foodId === n.foodId).map((i) => i.recipe))] }))
  // Staples that run low belong on the list even when no recipe asks for them.
  const low = lots.filter((l) => l.level === 'low' && !lines.some((n) => n.foodId === l.foodId))
  return [...lines, ...low.map((l) => ({ foodId: l.foodId, need: 0, have: 0, buy: 1, recipes: [] }))]
}

export const portionsLeft = (b: Batch) => b.fridge + b.freezer
/** Portions not yet given to a day from today on. */
export const unplanned = (b: Batch, plans: Plan[], today: string) =>
  portionsLeft(b) - plans.filter((p) => p.batchId === b.id && !p.eaten && p.date >= today).length

export const eatenTotal = (eaten: Eaten[], on: string) =>
  eaten.filter((e) => e.on === on).reduce<Nutrition>((t, e) => [t[0] + e.n[0], t[1] + e.n[1], t[2] + e.n[2], t[3] + e.n[3]], [0, 0, 0, 0])
