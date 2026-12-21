import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { db } from './db'
import type { Batch, Eaten, Food, ListExtra, ListRecipe, Lot, Plan, Product, Recipe } from './lib/types'

export interface Data {
  foods: Map<string, Food>
  products: Map<string, Product>
  recipes: Map<string, Recipe>
  lots: Lot[]
  listRecipes: ListRecipe[]
  listExtras: ListExtra[]
  cart: Set<string>
  batches: Batch[]
  eaten: Eaten[]
  plans: Plan[]
}
const Ctx = createContext<Data | null>(null)
export const useData = () => useContext(Ctx)!

/** Loads everything the screens show, and keeps it live. One person's data easily fits in memory. */
export function DataProvider({ children }: { children: ReactNode }) {
  const raw = useLiveQuery(() => Promise.all([
    db.foods.toArray(), db.products.toArray(), db.recipes.toArray(), db.lots.toArray(), db.listRecipes.toArray(),
    db.listExtras.toArray(), db.cart.toArray(), db.batches.toArray(), db.eaten.toArray(), db.plans.toArray(),
  ]))
  const data = useMemo<Data | null>(() => raw?.[0].length ? {
    foods: new Map(raw[0].map((f) => [f.id, f])),
    products: new Map(raw[1].map((p) => [p.barcode, p])),
    recipes: new Map(raw[2].sort((a, b) => b.createdAt - a.createdAt).map((r) => [r.id, r])),
    lots: raw[3], listRecipes: raw[4], listExtras: raw[5], cart: new Set(raw[6].map((c) => c.foodId)),
    batches: raw[7], eaten: raw[8], plans: raw[9],
  } : null, [raw])
  return data ? <Ctx.Provider value={data}>{children}</Ctx.Provider> : null
}
