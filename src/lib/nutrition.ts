import type { Nutrition } from './types'

export const ZERO: Nutrition = [0, 0, 0, 0]
export const add = (a: Nutrition, b: Nutrition): Nutrition => [a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3]]
export const times = (n: Nutrition, by: number): Nutrition => [n[0] * by, n[1] * by, n[2] * by, n[3] * by]

/** Totals for amounts of food, where each `n` is per 100 g. */
export const total = (parts: { n: Nutrition; grams: number }[]) =>
  parts.reduce((sum, p) => add(sum, times(p.n, p.grams / 100)), ZERO)

/** Turns "per 30 g serving" label values into per 100 g. */
export const per100 = (n: Nutrition, servingGrams: number) => times(n, 100 / servingGrams)
