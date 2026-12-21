export const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const parseDay = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const today = () => iso(new Date())
export const addDays = (s: string, n: number) => { const d = parseDay(s); d.setDate(d.getDate() + n); return iso(d) }
export const daysUntil = (s: string, from = today()) => Math.round((parseDay(s).getTime() - parseDay(from).getTime()) / 864e5)

/** The Monday of the week a day is in. */
export const monday = (s: string) => addDays(s, -((parseDay(s).getDay() + 6) % 7))

const show = (s: string, o: Intl.DateTimeFormatOptions) => parseDay(s).toLocaleDateString('en-CA', o)
export const weekday = (s: string) => `${show(s, { weekday: 'short' }).replace('.', '')} ${parseDay(s).getDate()}`

/** "tomorrow", "Wed, Dec 23", "Feb 10" or "Nov 2028", as precise as is useful. */
export function sayDay(s: string, from = today()) {
  const left = daysUntil(s, from)
  if (left === 0) return 'today'
  if (left === 1) return 'tomorrow'
  if (left === -1) return 'yesterday'
  if (Math.abs(left) <= 14) return show(s, { weekday: 'short', month: 'short', day: 'numeric' }).replace(/\./g, '')
  if (Math.abs(left) <= 300) return show(s, { month: 'short', day: 'numeric' }).replace(/\./g, '')
  return show(s, { month: 'short', year: 'numeric' }).replace(/\./g, '')
}
