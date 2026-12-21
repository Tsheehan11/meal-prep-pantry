import { describe, expect, it } from 'vitest'
import foodsJson from '../src/data/foods.json'
import type { Food, Lot, Product, Recipe } from '../src/lib/types'
import { matchFood, mentions, parseIngredient, parseRecipe } from '../src/lib/parse'
import { groceries, portionNutrition, shortfall, take, unplanned } from '../src/lib/pantry'
import { boughtGrams, buyAmount } from '../src/lib/format'
import { per100 } from '../src/lib/nutrition'
import { strToU8, zipSync } from 'fflate'
import { readZip } from '../src/lib/flavorish'
import { sayAmount } from '../src/lib/format'
import { monday, sayDay } from '../src/lib/dates'

const foods = foodsJson as unknown as Food[]
const map = new Map(foods.map((f) => [f.id, f]))
const p = (s: string) => { const r = parseIngredient(s, foods); return [r.matches[0]?.id, r.grams === null ? null : Math.round(r.grams), r.matches.length] }
let k = 0
const lot = (foodId: string, grams: number, more: Partial<Lot> = {}): Lot => ({ id: `l${++k}`, foodId, grams, place: 'Fridge', addedOn: '2026-12-21', addedGrams: grams, addedAt: k, ...more })

describe('ingredient lines', () => {
  it.each([
    ['1⅓ cups rice', 'long-grain-rice-dry', 247],
    ['1 can black beans', 'black-beans-canned', 240],
    ['1 (15 oz) can black beans, drained and rinsed', 'black-beans-canned', 240],
    ['2 x 400g cans chickpeas', 'chickpeas-canned', 506],
    ['1½ bell peppers', 'bell-peppers', 179],
    ['1 1/2 tbsp olive oil', 'olive-oil', 20],
    ['¾ cup grated cheddar', 'cheddar', 85],
    ['3 cloves garlic, minced', 'garlic', 9],
    ['2 lb lean ground beef', 'ground-beef-lean-90', 907],
    ['2 (6 oz) salmon fillets', 'salmon-atlantic', 340],
    ['1 cup (185 g) brown rice', 'brown-rice-dry', 185],
    ['2-3 large carrots, peeled', 'carrots', 183],
    ['4 tablespoons peanut butter', 'peanut-butter', 65],
    ['1 tsp garlic powder', 'garlic-powder', 3],
    ['200g Greek yogurt, 0%', 'greek-yogurt-0', 200],
    ['1 tbsp soy sauce', 'soy-sauce', 16],
    ['500 ml chicken stock', 'chicken-broth', 519],
    ['- 2 eggs', 'eggs', 100],
    ['Salt to taste', 'salt', 0],
    ['1.2 kg chicken thighs, skinless', 'chicken-thighs-skinless', 1200],
    ['2 cups shredded cabbage', 'cabbage', 178],
    ['1 tablespoon dijon mustard', 'mustard', 16],
    ['0,5 kg potatoes', 'potatoes', 500],
  ])('%s', (text, id, g) => expect(p(text).slice(0, 2)).toEqual([id, g]))

  it('asks when skin on or off changes the calories', () => {
    expect(matchFood('600 g chicken thighs', foods).map((f) => f.id)).toEqual(['chicken-thighs-skinless', 'chicken-thighs-with-skin'])
  })
  it('admits when it cannot work out grams or the food', () => {
    expect(p('1 jar salsa')).toEqual(['salsa', null, 1])
    expect(p('2 cups dragonfruit')[0]).toBeUndefined()
  })
})

const TEXT = `Chicken burrito bowls
Serves 4

Ingredients
600 g chicken thighs
1⅓ cups rice
1 can black beans
For the topping:
80 g cheddar

Instructions
1. Rinse the rice, then simmer it covered.
2. Sear the chicken.
`
describe('pasted recipes', () => {
  it('reads name, portions, ingredients and steps', () => {
    const r = parseRecipe(TEXT, foods)
    expect(r.name).toBe('Chicken burrito bowls'); expect(r.portions).toBe(4)
    expect(r.items.map((i) => i.matches[0].id)).toEqual(['chicken-thighs-skinless', 'long-grain-rice-dry', 'black-beans-canned', 'cheddar'])
    expect(r.steps).toEqual(['Rinse the rice, then simmer it covered.', 'Sear the chicken.'])
  })
  it('copes without headings', () => {
    const r = parseRecipe('Oats\n80 g oats\n1 cup milk\nMix and leave overnight.', foods)
    expect(r.items).toHaveLength(2); expect(r.steps).toEqual(['Mix and leave overnight.'])
  })
  it('shows foods in the steps that use them', () => {
    expect(mentions('Sear the chicken in the oil', map.get('olive-oil')!)).toBe(true)
    expect(mentions('Drain the beans', map.get('black-pepper')!)).toBe(false)
  })
})

const bowl: Recipe = { id: 'r', name: 'Bowl', portions: 4, prep: 8, steps: [], createdAt: 0, items: [
  { foodId: 'cheddar', grams: 80, text: '' }, { foodId: 'black-beans-canned', grams: 240, text: '' }, { foodId: 'water', grams: 500, text: '' }] }
const shelf = (lots: Lot[], products: Product[] = []) => ({ foods: map, lots, products: new Map(products.map((x) => [x.barcode, x])) })

describe('pantry and groceries', () => {
  it('only buys what the pantry is short of, across recipes', () => {
    const lines = groceries([{ recipeId: 'r', portions: 8 }, { recipeId: 'r2', portions: 1 }],
      new Map([['r', bowl], ['r2', { ...bowl, id: 'r2', name: 'Toast', portions: 1, items: [{ foodId: 'cheddar', grams: 40, text: '' }] }]]), [lot('cheddar', 120)])
    expect(lines.find((l) => l.foodId === 'cheddar')).toMatchObject({ need: 200, buy: 80, recipes: ['Bowl', 'Toast'] })
    expect(lines.some((l) => l.foodId === 'water')).toBe(false)
  })
  it('counts a repeated ingredient once against the pantry', () => {
    expect(shortfall([{ foodId: 'cheddar', grams: 80 }, { foodId: 'cheddar', grams: 80 }], [lot('cheddar', 100)])[0].buy).toBe(60)
  })
  it('uses the oldest pack first, with the label values of each pack', () => {
    const label: Product = { barcode: '1', name: 'Light cheddar', foodId: 'cheddar', packGrams: 200, n: [300, 27, 4, 20], source: 'you' }
    const old = lot('cheddar', 50, { bestBefore: '2026-12-24', barcode: '1' })
    const r = take({ foodId: 'cheddar', grams: 100 }, shelf([lot('cheddar', 200, { bestBefore: '2027-02-01' }), old], [label]))
    expect(r.takes.map((t) => t.grams)).toEqual([50, 50]); expect(r.takes[0].lot).toBe(old)
    expect(r.n[0]).toBeCloseTo(150 + 202)
  })
  it('nutrition per portion does not depend on the batch size', () => {
    expect(portionNutrition(bowl, 8, shelf([]))[0]).toBeCloseTo(portionNutrition(bowl, 4, shelf([]))[0])
    expect(portionNutrition(bowl, 4, shelf([]))[0]).toBeCloseTo((80 * 4.04 + 240 * 0.91) / 4, 0)
  })
  it('buys whole cans', () => {
    expect(buyAmount(300, map.get('black-beans-canned'))).toBe('2 cans'); expect(boughtGrams(300, map.get('black-beans-canned'))).toBe(480)
    expect(buyAmount(400, map.get('bell-peppers'))).toBe('400 g (about 4)')
  })
  it('converts labels per serving', () => expect(per100([120, 6, 1, 10], 30)[0]).toBeCloseTo(400))
  it('holds planned portions back', () => {
    const b = { id: 'b', recipeId: 'r', name: '', n: [1, 1, 1, 1] as [number, number, number, number], fridge: 2, freezer: 1, cookedOn: '', fridgeBy: '' }
    const plan = (date: string, eaten = false) => ({ id: date, date, meal: 'lunch' as const, batchId: 'b', name: '', kcal: 1, eaten })
    expect(unplanned(b, [plan('2026-12-20'), plan('2026-12-22'), plan('2026-12-21', true)], '2026-12-21')).toBe(2)
  })
  it('weeks start on Monday', () => { expect(monday('2026-12-27')).toBe('2026-12-21'); expect(sayDay('2026-12-22', '2026-12-21')).toBe('tomorrow') })
})

describe('staples', () => {
  const spiced: Recipe = { ...bowl, items: [{ foodId: 'cumin', grams: 2, text: '' }] }
  const buy = (lots: Lot[]) => groceries([{ recipeId: 'r', portions: 4 }], new Map([['r', spiced]]), lots).filter((l) => l.buy).map((l) => l.foodId)
  it('are bought when missing or low, and left off when there', () => {
    expect(buy([])).toEqual(['cumin']); expect(buy([lot('cumin', 0, { level: 'low' })])).toEqual(['cumin']); expect(buy([lot('cumin', 0, { level: 'have' })])).toEqual([])
  })
  it('go on the list when low, even without a recipe', () => expect(groceries([], new Map(), [lot('olive-oil', 0, { level: 'low' })])[0].foodId).toBe('olive-oil'))
  it('still count for nutrition', () => expect(take({ foodId: 'olive-oil', grams: 10 }, shelf([lot('olive-oil', 0, { level: 'have' })])).n[0]).toBeCloseTo(88.4))
})

describe('Flavorish ZIP', () => {
  const zip = (o: unknown) => readZip(zipSync({ 'manifest.json': strToU8('{}'), 'recipes/abc.json': strToU8(JSON.stringify(o)), 'recipes/bad.json': strToU8('{') }), foods)
  it('reads plain lists, and marks lines it is unsure of', () => {
    const [r, ...more] = zip({ title: 'Bowl', servings: 4, ingredients: ['600 g chicken thighs', '240 g rice'], instructions: '1. Cook rice\n2. Fry' })
    expect(more).toEqual([]); expect(r).toMatchObject({ id: 'flavorish-abc', name: 'Bowl', portions: 4, steps: ['Cook rice', 'Fry'] })
    expect(r.items.map((i) => [i.foodId, i.grams, !!i.ask])).toEqual([['', 0, true], ['long-grain-rice-dry', 240, false]])
    expect(portionNutrition(r, 4, shelf([]))[0]).toBeCloseTo(219)
  })
  it('reads sections and split-up amounts', () => {
    const [r] = zip({ recipe: { name: 'Oats', recipeYield: 'Serves 2', ingredients: [{ name: 'Base', items: [{ quantity: 1, unit: 'cup', name: 'rolled oats' }] }], steps: [{ text: 'Mix.' }] } })
    expect(r.portions).toBe(2); expect(r.items[0]).toMatchObject({ foodId: 'rolled-oats', grams: 81 }); expect(r.steps).toEqual(['Mix.'])
  })
})
it('counts eggs', () => { expect(sayAmount(300, map.get('eggs'))).toBe('6 eggs'); expect(sayAmount(50, map.get('eggs'))).toBe('1 egg') })
