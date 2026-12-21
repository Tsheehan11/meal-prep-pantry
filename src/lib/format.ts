import type { Food, Nutrition } from './types'

export const num = (x: number) => Math.round(x).toLocaleString('en-CA')
export const grams = (g: number) =>
  g >= 1000 ? `${Math.round(g / 10) / 100} kg` : g > 0 && g < 10 ? `${Math.round(g * 10) / 10} g` : `${Math.round(g)} g`
export const plural = (n: number, one: string, many = /(s|ch|sh)$/.test(one) ? one + 'es' : /[^aeiou]y$/.test(one) ? one.slice(0, -1) + 'ies' : /(tomato|potato|mango)$/.test(one) ? one + 'es' : one + 's') =>
  `${num(n)} ${n === 1 ? one : many}`
export const macros = (n: Nutrition) => `${num(n[0])} kcal, ${num(n[1])} g protein`

const COUNTED = ['egg', 'can', 'tortilla', 'slice', 'fillet']
export const counted = (food?: Food) => !!food?.each && COUNTED.includes(food.unit ?? '')
/** "6 eggs" or "2 cans" where people count, grams everywhere else. */
export function sayAmount(g: number, food?: Food) {
  if (!counted(food)) return grams(g)
  const n = Math.round((g / food!.each!) * 10) / 10
  return n === 1 ? `1 ${food!.unit}` : plural(2, food!.unit!).replace('2', String(n))
}

const SOLD_WHOLE = ['can', 'block', 'bunch', 'head']
const wholeCount = (g: number, each: number) => Math.max(1, Math.ceil(g / each - 0.05))
/** What to put on a shopping list: whole cans, or grams with a count for things like peppers. */
export function buyAmount(g: number, food?: Food) {
  if (!food?.each || !food.unit) return grams(g)
  if (SOLD_WHOLE.includes(food.unit)) return plural(wholeCount(g, food.each), food.unit)
  const count = Math.ceil(g / food.each - 0.15)
  return count < 1 ? grams(g) : `${grams(g)} (about ${count})`
}
/** Grams actually brought home for a shopping list line, since cans can't be split. */
export function boughtGrams(g: number, food?: Food) {
  if (food?.each && food.unit && SOLD_WHOLE.includes(food.unit)) return wholeCount(g, food.each) * food.each
  return Math.ceil(g)
}
