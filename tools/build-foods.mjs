// Builds the app's food tables from the USDA National Nutrient Database SR28 (public domain).
//   npm pack fda-nutrient-database@1.0.2 && tar xzf fda-nutrient-database-1.0.2.tgz
//   node tools/build-foods.mjs package/data
import { readFileSync, writeFileSync } from 'node:fs'

const dir = process.argv[2]
const rows = (name) =>
  readFileSync(`${dir}/${name}`, 'latin1').split(/\r?\n/).filter(Boolean)
    .map((line) => line.split('^').map((cell) => cell.replace(/^~|~$/g, '')))

const nutrition = new Map(rows('ABBREV.txt').map((r) => [r[0], [r[3], r[4], r[7], r[5]].map(Number)]))
const all = rows('FOOD_DES.txt').filter((r) => nutrition.has(r[0])).map((r) => [r[0], r[2], ...nutrition.get(r[0])])
writeFileSync('public/usda.json', JSON.stringify(all))

/** Besides spices and oils, these are tracked as "have" or "running low", not in grams. */
const STAPLES = new Set(['Baking powder', 'Baking soda', 'Cornstarch', 'Vanilla extract', 'Soy sauce', 'Hot sauce', 'Sriracha', 'Worcestershire sauce', 'Fish sauce', 'Mustard', 'Apple cider vinegar', 'Balsamic vinegar', 'Red wine vinegar'])

const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const common = readFileSync('tools/common-foods.txt', 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => {
  const [name, usda, aisle, place, cup, each, unit, names] = l.split('|')
  if (!nutrition.has(usda)) throw new Error(`No USDA food ${usda} for ${name}`)
  const staple = aisle === 'Spices' || / oil$/.test(name) || STAPLES.has(name)
  return { id: slug(name), name, usda, n: nutrition.get(usda), aisle, place, ...(cup && { cup: +cup }), ...(each && { each: +each, unit }), ...(staple && { staple }), names: names.split(',') }
})
writeFileSync('src/data/foods.json', '[\n' + common.map((f) => JSON.stringify(f)).join(',\n') + '\n]\n')
console.log(`${common.length} common foods, ${all.length} in the full table`)
