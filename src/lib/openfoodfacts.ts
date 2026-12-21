import type { Nutrition } from './types'

export interface Found { name: string; packGrams: number | null; n: Nutrition | null }

/** Looks a barcode up. Returns null when Open Food Facts doesn't have it, and throws when it can't be reached. */
export async function lookUp(barcode: string): Promise<Found | null> {
  const res = await fetch(
    `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,product_name_en,brands,quantity,product_quantity,product_quantity_unit,nutriments`,
    { signal: AbortSignal.timeout(8000) },
  )
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`Open Food Facts answered ${res.status}`)
  return readProduct(await res.json())
}

const number = (x: unknown) => { const v = typeof x === 'string' ? parseFloat(x) : x; return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null }

export function readProduct(body: any): Found | null {
  const p = body?.product
  if (!p || body.status === 0) return null
  const m = p.nutriments ?? {}
  const kj = number(m.energy_100g)
  const kcal = number(m['energy-kcal_100g']) ?? (kj === null ? null : kj / 4.184)
  const rest = [number(m.proteins_100g), number(m.carbohydrates_100g), number(m.fat_100g)]
  // A label with a gap in it would quietly count as 0, so treat it as unknown.
  const n = kcal === null || rest.includes(null) ? null : ([kcal, ...rest] as Nutrition)
  const title = String(p.product_name_en || p.product_name || '').trim()
  const brand = String(p.brands || '').split(',')[0].trim()
  const name = brand && !title.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${title}`.trim() : title
  if (!name && !n) return null
  return { name, packGrams: number(p.product_quantity) || null, n }
}
