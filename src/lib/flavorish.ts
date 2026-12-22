import { strFromU8, unzipSync } from 'fflate'
import { parseIngredient } from './parse'
import type { Food, Recipe } from './types'

// The Flavorish ZIP holds a manifest.json and a recipes folder with one JSON file per recipe.
// Flavorish doesn't publish the field names, so this accepts the usual ones, schema.org's included.

type Json = Record<string, unknown>
const isObject = (x: unknown): x is Json => typeof x === 'object' && x !== null && !Array.isArray(x)
const first = (o: Json, keys: string[]) => keys.map((k) => o[k]).find((v) => v !== undefined && v !== null && v !== '')

const LISTS = ['items', 'ingredients', 'steps', 'instructions', 'itemListElement']
const TEXTS = ['text', 'raw', 'original', 'rawText', 'originalText', 'display', 'instruction', 'step', 'description']

/** Turns text, lists, sections and objects into plain lines. */
export function lines(x: unknown): string[] {
  if (typeof x === 'string') return x.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
  if (Array.isArray(x)) return x.flatMap(lines)
  if (!isObject(x)) return []
  const inside = first(x, LISTS)
  if (inside) return lines(inside)
  const text = first(x, TEXTS)
  if (typeof text === 'string') return lines(text)
  const line = [first(x, ['quantity', 'amount', 'qty']), first(x, ['unit', 'units']), first(x, ['name', 'ingredient', 'food', 'title']), first(x, ['note', 'notes', 'preparation'])]
    .map((v) => (isObject(v) ? first(v, ['name', 'value']) : v)).filter((v) => typeof v === 'string' || typeof v === 'number')
  return line.length ? [line.join(' ')] : []
}

export interface Fields { name: string; portions: number | null; items: string[]; steps: string[] }
/** Reads the parts of a recipe as text, from a Flavorish file or a website's schema.org data. */
export function readFields(json: unknown): Fields | null {
  let o = json
  if (isObject(o) && isObject(o.recipe)) o = o.recipe
  if (!isObject(o)) return null
  const name = first(o, ['title', 'name'])
  const items = lines(first(o, ['ingredients', 'recipeIngredient', 'ingredientSections', 'ingredientGroups'])).filter((l) => !/:$/.test(l))
  if (typeof name !== 'string' || !items.length) return null
  const serves = first(o, ['servings', 'serves', 'recipeYield', 'yield', 'portions'])
  const count = Number(String(isObject(serves) ? first(serves, ['value', 'amount', 'quantity']) : serves).match(/\d+(\.\d+)?/)?.[0] ?? 0)
  return {
    name: name.trim(), items, portions: count ? Math.min(40, Math.max(1, Math.round(count))) : null,
    steps: lines(first(o, ['instructions', 'recipeInstructions', 'steps', 'directions', 'method', 'instructionSections'])).map((s) => s.replace(/^\d+[.)]\s*/, '')),
  }
}

export function readRecipeJson(json: unknown, id: string, foods: Food[], now: number): Recipe | null {
  const f = readFields(json)
  if (!f) return null
  const portions = f.portions ?? 4
  return {
    id, name: f.name, portions, prep: portions, createdAt: now, steps: f.steps,
    items: f.items.map((text) => {
      const p = parseIngredient(text, foods)
      const sure = p.matches.length === 1 && p.grams !== null
      return sure ? { text, foodId: p.matches[0].id, grams: p.grams! } : { text, foodId: '', grams: 0, ask: true }
    }),
  }
}

export function readZip(zip: Uint8Array, foods: Food[]): Recipe[] {
  const files = unzipSync(zip, { filter: (f) => /(^|\/)recipes\/[^/]+\.json$/i.test(f.name) })
  const now = Date.now()
  return Object.entries(files).flatMap(([path, bytes], i) => {
    try {
      const id = `flavorish-${path.split('/').pop()!.replace(/\.json$/i, '')}`
      return readRecipeJson(JSON.parse(strFromU8(bytes)), id, foods, now - i) ?? []
    } catch { return [] }
  })
}
