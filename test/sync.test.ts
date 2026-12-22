import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Lot } from '../src/lib/types'

const lot = (id: string, grams = 100): Lot => ({ id, foodId: 'cheddar', grams, place: 'Fridge', addedOn: '2026-12-21', addedGrams: grams, addedAt: 1 })
let m: typeof import('../src/db')
const sendAll = async () => { const c = await m.unsent(500); await m.markSent(c); return c }

beforeAll(async () => {
  // A phone that already used the first version of the app, before syncing existed.
  const old = new Dexie('meal-prep-pantry')
  old.version(1).stores({
    foods: 'id', products: 'barcode', recipes: 'id', lots: 'id, foodId', listRecipes: 'recipeId',
    listExtras: 'id', cart: 'foodId', batches: 'id', eaten: 'id, on', plans: 'id, batchId, date',
  })
  await old.table('lots').add(lot('old'))
  await old.table('foods').bulkAdd([{ id: 'cheddar', name: 'Cheddar', names: [], n: [1, 1, 1, 1] }, { id: 'mine-1', name: 'Mine', names: [], mine: true, n: [1, 1, 1, 1] }])
  old.close()
  m = await import('../src/db')
  await m.loadFoods()
})

describe('keeping track of changes', () => {
  it('sends what was there before syncing, but not the built-in foods', async () => {
    expect((await sendAll()).map((c) => `${c.kind} ${c.id}`).sort()).toEqual(['foods mine-1', 'lots old'])
    await m.loadFoods()
    expect(await m.unsent(500)).toEqual([])
  })
  it('notices additions, edits and every kind of deletion', async () => {
    await m.addLot({ foodId: 'cheddar', grams: 50, place: 'Freezer' })
    await m.db.lots.update('old', { grams: 80 })
    let c = await sendAll()
    // Adding food also takes it out of the cart, so that is a third change.
    expect(c.filter((x) => x.kind === 'lots').map((x) => (x.data as Lot).grams).sort()).toEqual([50, 80])
    await m.db.lots.where('foodId').equals('cheddar').delete()
    c = await sendAll()
    expect(c.length).toBe(2); expect(c.every((x) => x.data === null)).toBe(true)
    await m.db.listExtras.bulkAdd([{ id: 'a', name: 'Coffee', got: false }, { id: 'b', name: 'Tea', got: false }]); await sendAll()
    await m.db.listExtras.clear()
    expect((await sendAll()).map((x) => [x.id, x.data])).toEqual([['a', null], ['b', null]])
  })
  it('keeps a change that was made while the previous one was being sent', async () => {
    await m.db.lots.put(lot('busy', 1))
    const sending = await m.unsent(500)
    await m.db.lots.update('busy', { grams: 2 })
    await m.markSent(sending)
    expect((await sendAll())[0].data).toMatchObject({ grams: 2 })
  })
})

describe('changes from other devices', () => {
  const change = (id: string, data: unknown, changed_at: number, version: number) => ({ kind: 'lots', id, data, changed_at, version })
  it('are applied without being sent back', async () => {
    const at = Date.now() + 1000
    await m.applyChanges([change('new', lot('new', 5), at, 7), change('busy', null, at, 8), { ...change('x', {}, at, 9), kind: 'fromTheFuture' }])
    expect((await m.db.lots.get('new'))?.grams).toBe(5); expect(await m.db.lots.get('busy')).toBeUndefined()
    expect(await m.cursor()).toBe(9); expect(await m.unsent(500)).toEqual([])
  })
  it('lose to a later change here, and win from an earlier one', async () => {
    await m.db.lots.update('new', { grams: 6 })
    const [mine] = await m.unsent(500)
    expect(mine.changed_at).toBeGreaterThan(Date.now())
    await m.applyChanges([change('new', lot('new', 1), mine.changed_at - 1, 10)])
    expect((await m.db.lots.get('new'))?.grams).toBe(6); expect((await m.unsent(500)).length).toBe(1)
    await m.applyChanges([change('new', null, mine.changed_at + 1, 11)])
    expect(await m.db.lots.get('new')).toBeUndefined(); expect(await m.unsent(500)).toEqual([])
  })
  it('restart from the beginning with another account, which gets everything on the device', async () => {
    await m.claimFor('one'); await sendAll(); await m.applyChanges([change('z', lot('z'), Date.now(), 20)])
    await m.claimFor('one'); expect(await m.cursor()).toBe(20); expect(await m.unsent(500)).toEqual([])
    await m.claimFor('two'); expect(await m.cursor()).toBe(0); expect((await m.unsent(500)).some((c) => c.id === 'z')).toBe(true)
  })
})

it('a restored backup replaces the data on other devices too', async () => {
  await m.db.lots.clear(); await m.db.lots.put(lot('kept')); const file = await m.backup()
  await m.db.lots.put(lot('extra')); await sendAll()
  await m.restore(file)
  const c = await sendAll()
  expect(c.find((x) => x.id === 'extra')?.data).toBeNull(); expect(c.find((x) => x.id === 'kept')?.data).toMatchObject({ grams: 100 })
})
