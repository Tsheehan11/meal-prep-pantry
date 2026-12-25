// Finds the schema.org recipe that most recipe sites put in their pages for search engines.

type Json = Record<string, unknown>
export interface PageRecipe { name: string; recipeYield?: unknown; recipeIngredient: unknown; recipeInstructions?: unknown }

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', deg: '°', ndash: '–', mdash: '—', hellip: '…', times: '×', frasl: '/',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', frac12: '½', frac13: '⅓', frac23: '⅔', frac14: '¼', frac34: '¾', frac18: '⅛', frac38: '⅜', frac58: '⅝', frac78: '⅞',
  eacute: 'é', egrave: 'è', ecirc: 'ê', aacute: 'á', agrave: 'à', acirc: 'â', ntilde: 'ñ', ccedil: 'ç', ouml: 'ö', uuml: 'ü', auml: 'ä', iacute: 'í', oacute: 'ó', uacute: 'ú',
}
const decode = (s: string) => s.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]+\d*));/gi, (all, dec, hex, name) => {
  if (name) return NAMED[name] ?? NAMED[name.toLowerCase()] ?? all
  const code = dec ? Number(dec) : parseInt(hex, 16)
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
})
/** Turns a bit of HTML into plain text, with a line for each paragraph or list item. Some sites escape twice. */
export const plain = (s: string) =>
  decode(decode(s).replace(/<br\b[^>]*>|<\/(?:p|li|div|h\d)>/gi, '\n').replace(/<\/?[a-z][^>]*>/gi, ''))
    .replace(/[^\S\n]+/g, ' ').replace(/ ?\n\s*/g, '\n').trim()

const clean = (x: unknown): unknown =>
  typeof x === 'string' ? plain(x) : Array.isArray(x) ? x.map(clean)
    : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).filter(([k]) => KEEP.has(k)).map(([k, v]) => [k, clean(v)])) : x
const KEEP = new Set(['name', 'text', 'itemListElement', 'value', 'description'])

const parse = (s: string): unknown => {
  const text = s.replace(/^\s*(?:<!--|\/\/\s*<!\[CDATA\[|<!\[CDATA\[)/, '').replace(/(?:-->|\/\/\s*\]\]>|\]\]>)\s*$/, '')
  // Line breaks inside strings are a common mistake, so try again without them.
  for (const t of [text, text.replace(/[\u0000-\u001f]+/g, ' ')]) try { return JSON.parse(t) } catch { /* try the next */ }
  return null
}

const isRecipe = (o: Json) => [o['@type']].flat().some((t) => typeof t === 'string' && /(^|[/:])Recipe$/i.test(t))
function* recipes(x: unknown, depth = 0): Generator<Json> {
  if (!x || typeof x !== 'object' || depth > 8) return
  if (!Array.isArray(x) && isRecipe(x as Json)) yield x as Json
  for (const v of Object.values(x)) yield* recipes(v, depth + 1)
}

export function findRecipe(html: string): PageRecipe | null {
  for (const [, json] of html.matchAll(/<script\b[^>]*\btype\s*=\s*["']?application\/ld\+json\b[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    for (const r of recipes(parse(json))) {
      const items = r.recipeIngredient ?? r.ingredients
      if (typeof r.name !== 'string' || !items || (Array.isArray(items) && !items.length)) continue
      return { name: plain(r.name), recipeYield: clean(r.recipeYield), recipeIngredient: clean(items), recipeInstructions: clean(r.recipeInstructions) }
    }
  }
  return null
}
