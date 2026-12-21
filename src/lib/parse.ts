import type { Food } from './types'

export interface ParsedItem {
  text: string
  /** Best match first. More than one means the text fits them equally well. */
  matches: Food[]
  /** null when the text gives an amount that can't be turned into grams. */
  grams: number | null
}
export interface ParsedRecipe { name: string; portions: number | null; items: ParsedItem[]; steps: string[] }

const FRACTIONS: Record<string, string> = { '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4', '⅕': '1/5', '⅖': '2/5', '⅗': '3/5', '⅘': '4/5', '⅙': '1/6', '⅚': '5/6', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8' }
const tidy = (s: string) =>
  s.replace(/[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]/g, (c) => ` ${FRACTIONS[c]} `).replace(/⁄/g, '/').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim()

const NUM = String.raw`(?:\d+\s+\d+/\d+|\d+/\d+|\d*[.,]?\d+)`
const amount = (s: string) =>
  s.trim().split(/\s+/).reduce((sum, p) => { const [a, b] = p.replace(',', '.').split('/').map(Number); return sum + (b ? a / b : a) }, 0)

type Unit = { g: number } | { ml: number } | { count: string }
const UNITS: [RegExp, Unit][] = [
  [/^(kilograms?|kgs?)\b/i, { g: 1000 }],
  [/^(grams?|gr|g)\b/i, { g: 1 }],
  [/^(ounces?|oz)\b/i, { g: 28.35 }],
  [/^(pounds?|lbs?)\b/i, { g: 453.6 }],
  [/^(millilit(?:er|re)s?|mls?)\b/i, { ml: 1 }],
  [/^(lit(?:er|re)s?|l)\b/i, { ml: 1000 }],
  [/^(fluid ounces?|fl\.? ?oz)\b/i, { ml: 29.57 }],
  [/^cups?\b/i, { ml: 240 }],
  [/^(tablespoons?|tbsps?|tbs|T)\b/, { ml: 15 }],
  [/^(tablespoons?|tbsps?|tbs)\b/i, { ml: 15 }],
  [/^(teaspoons?|tsps?|t)\b/i, { ml: 5 }],
  [/^(pinch(?:es)?|dash(?:es)?)\b/i, { ml: 0.4 }],
  [/^(cans?|tins?)\b/i, { count: 'can' }],
  [/^(cloves?)\b/i, { count: 'clove' }],
  [/^(slices?)\b/i, { count: 'slice' }],
  [/^(fillets?|filets?)\b/i, { count: 'fillet' }],
  [/^(stalks?|ribs?)\b/i, { count: 'stalk' }],
  [/^(heads?)\b/i, { count: 'head' }],
  [/^(bunch(?:es)?)\b/i, { count: 'bunch' }],
  [/^(blocks?)\b/i, { count: 'block' }],
  [/^(scoops?)\b/i, { count: 'scoop' }],
  [/^(packages?|packs?|packets?|jars?|bottles?|bags?|containers?|boxes|box|cartons?|handfuls?|sprigs?)\b/i, { count: '?' }],
]
const readUnit = (s: string) => {
  const t = s.replace(/^\s*-?\s*/, '')
  for (const [re, unit] of UNITS) { const m = t.match(re); if (m) return { unit, rest: t.slice(m[0].length).replace(/^\./, '') } }
  return null
}

const IGNORE = new Set('a an the of and or to for with in into fresh freshly large small medium big chopped diced sliced minced grated shredded crushed peeled cubed drained rinsed cooked uncooked raw dry dried ripe optional taste about boneless organic plus more extra finely roughly thinly cut piece pieces packed level heaping serving garnish divided melted softened room temperature trimmed halved quartered seeded cored pitted halves strips bite sized size low sodium reduced fat free'.split(' '))
const KEEP_IF_USED = new Set(['extra', 'dry', 'dried', 'fresh', 'boneless'])
const single = (w: string) =>
  w.length < 4 || /(ss|us|is|hummus|couscous)$/.test(w) ? w
    : /ies$/.test(w) ? w.slice(0, -3) + 'y'
      : /(oes|ches|shes|sses|xes)$/.test(w) ? w.slice(0, -2)
        : /leaves$/.test(w) ? 'leaf' : /s$/.test(w) ? w.slice(0, -1) : w
export const words = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f']/g, '').split(/[^a-z0-9%]+/).filter(Boolean).map(single)

/** Finds the foods an ingredient line means. The most specific name wins; equal ones are all returned. */
export function matchFood(text: string, foods: Food[]): Food[] {
  const inText = new Set(words(text))
  let best = 0
  let hits: Food[] = []
  for (const food of foods) {
    let score = 0
    for (const name of [food.name, ...food.names]) {
      const need = words(name)
      const core = need.filter((w) => !IGNORE.has(w) || KEEP_IF_USED.has(w))
      if (core.length && core.every((w) => inText.has(w))) score = Math.max(score, core.length)
    }
    if (score > best) { best = score; hits = [food] } else if (score && score === best) hits.push(food)
  }
  return hits.slice(0, 4)
}

export function toGrams(qty: number, unit: Unit | null, food?: Food): number | null {
  if (unit && 'g' in unit) return qty * unit.g
  if (unit && 'ml' in unit) return food?.cup ? (qty * unit.ml * food.cup) / 240 : null
  if (!food?.each) return null
  // "3 stalks" of something counted in heads, say, can't be worked out.
  if (unit && unit.count !== food.unit) return null
  return qty * food.each
}

export function parseIngredient(raw: string, foods: Food[]): ParsedItem {
  const text = raw.replace(/^[\s\-*•▢☐□·]+/, '').trim()
  let s = tidy(text)
  // "2 x 400 g cans" and "2 (6 oz) fillets" give a count of a known size.
  const sized = s.match(new RegExp(String.raw`^(${NUM})\s*(?:x|×|\()\s*(${NUM})\s*-?\s*([a-z. ]+?)\)?\s+(.*)$`, 'i'))
  const plain = s.match(new RegExp(String.raw`^(?:about\s+)?(${NUM})(?:\s*(?:-|to)\s*(${NUM}))?\s*(.*)$`, 'i'))
  const noNotes = (x: string) => x.replace(/\([^)]*\)/g, ' ').split(/,| - | or /)[0]
  const find = (x: string) => { const short = matchFood(noNotes(x), foods); const full = matchFood(x.replace(/ or .*/, ''), foods); return full.length === 1 && short.length !== 1 ? full : short.length ? short : full }

  if (!plain) return { text, matches: find(s), grams: 0 }
  if (sized) {
    const size = readUnit(sized[3])
    if (size && ('g' in size.unit || 'ml' in size.unit)) {
      const after = readUnit(sized[4])
      const matches = find(after ? after.rest : sized[4])
      const food = matches[0]
      const count = amount(sized[1])
      // A can's printed weight includes liquid, so use the drained weight when we know it.
      if (food?.unit === 'can' && food.each && after && 'count' in after.unit && after.unit.count === 'can') return { text, matches, grams: count * food.each }
      const one = toGrams(amount(sized[2]), size.unit, food) ?? ('ml' in size.unit ? amount(sized[2]) * size.unit.ml : null)
      return { text, matches, grams: one === null ? null : count * one }
    }
  }
  const qty = amount(plain[2] ?? plain[1])
  s = plain[3]
  const u = readUnit(s)
  const matches = find(u ? u.rest : s)
  // "1 cup (185 g) rice" already says the weight.
  const weight = s.match(new RegExp(String.raw`\((?:about\s+)?(${NUM})\s*(kg|g|grams?)\)`, 'i'))
  if (weight) return { text, matches, grams: amount(weight[1]) * (/^kg/i.test(weight[2]) ? 1000 : 1) }
  return { text, matches, grams: toGrams(qty, u?.unit ?? null, matches[0]) }
}

const HEAD_ITEMS = /^(the\s+)?ingredients?\b.{0,20}$/i
const HEAD_STEPS = /^(instructions?|directions?|method|steps?|preparation|how to (make|cook).*)\s*:?$/i
const SERVES = /\b(?:serves|servings?|makes|yields?|portions?)\b\s*:?\s*(?:about\s+)?(\d+)|(\d+)\s*(?:servings?|portions?)\b/i

export function parseRecipe(raw: string, foods: Food[]): ParsedRecipe {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  let mode: 'top' | 'items' | 'steps' = 'top'
  const hasHeads = lines.some((l) => HEAD_ITEMS.test(l)) || lines.some((l) => HEAD_STEPS.test(l))
  let name = ''
  let portions: number | null = null
  const items: ParsedItem[] = []
  const steps: string[] = []
  const looksLikeItem = (l: string) => l.length < 90 && (/^[\s\-*•▢☐□·]*(\d|[½⅓⅔¼¾⅛])/.test(l) && !/^\d+[.)]\s/.test(l) || /^[-*•▢☐□·]/.test(l))
  for (const line of lines) {
    if (HEAD_ITEMS.test(line)) { mode = 'items'; continue }
    if (HEAD_STEPS.test(line)) { mode = 'steps'; continue }
    const serves = mode !== 'steps' && line.length < 60 ? line.match(SERVES) : null
    if (serves && portions === null) { portions = Number(serves[1] ?? serves[2]); continue }
    if (!name && mode === 'top' && !looksLikeItem(line)) { name = line.replace(/^#+\s*/, '').slice(0, 80); continue }
    if (mode === 'top' && (hasHeads || !looksLikeItem(line)) && !items.length) continue
    if (!hasHeads) mode = looksLikeItem(line) ? 'items' : 'steps'
    // Without a "Method" heading, the first long or numbered line starts the steps.
    else if (mode === 'items' && !lines.some((l) => HEAD_STEPS.test(l)) && (/^\d+[.)]\s/.test(line) || line.length > 90)) mode = 'steps'
    if (mode === 'items') { if (!/:$/.test(line) && /[a-z]/i.test(line)) items.push(parseIngredient(line, foods)) }
    else if (mode === 'steps') {
      const step = line.replace(/^(step\s*)?\d+\s*[.):]\s*/i, '').replace(/^step\s*\d+$/i, '').replace(/^[-*•]\s*/, '')
      if (step.length > 3) steps.push(step)
    }
  }
  return { name, portions, items, steps }
}

const VAGUE = new Set('black white red green yellow brown sweet ground whole wheat dry canned frozen fresh lean extra skinless regular powder sauce long grain sliced seed can plain part skim unsweetened baby large'.split(' '))
/** The foods a cooking step mentions, so the step can show how much of each. */
export function mentions(step: string, food: Food) {
  const inStep = new Set(words(step))
  return [food.name, ...food.names].some((name) => words(name).some((w) => !VAGUE.has(w) && !IGNORE.has(w) && w.length > 2 && inStep.has(w)))
}
