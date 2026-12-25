import { useSyncExternalStore } from 'react'
import { cloud } from './cloud'
import { applyChanges, claimFor, cursor, markSent, onLocalChange, unsent } from './db'

/** How often to look for changes from other devices while the app is open. */
const EVERY = 30_000
/** Waits for a pause in the changes, so a few taps become one request. */
const PAUSE = 1500
const PAGE = 500

export interface SyncState { email: string | null; status: 'idle' | 'syncing' | 'offline' | 'failed'; at: number | null; newPassword: boolean }
let state: SyncState = { email: null, status: 'idle', at: null, newPassword: false }
const listeners = new Set<() => void>()
const set = (x: Partial<SyncState>) => { state = { ...state, ...x }; listeners.forEach((f) => f()) }
export const useSync = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f) }, () => state)
export const passwordChanged = () => set({ newPassword: false })

/** Gets the changes of other devices, then sends this device's own. */
async function exchange(userId: string) {
  await claimFor(userId)
  for (;;) {
    const { data, error } = await cloud.from('items').select('kind,id,data,changed_at,version').gt('version', await cursor()).order('version').limit(PAGE)
    if (error) throw error
    if (data.length) await applyChanges(data)
    if (data.length < PAGE) break
  }
  for (;;) {
    const changes = await unsent(PAGE)
    if (!changes.length) break
    const { error } = await cloud.rpc('push_items', { changes })
    if (error) throw error
    await markSent(changes)
  }
}

let running = false
let again = false
export async function syncNow() {
  if (!state.email) return
  if (running) { again = true; return }
  running = true
  set({ status: 'syncing' })
  try {
    do {
      again = false
      // Two open tabs share one database, so only one of them syncs at a time.
      await navigator.locks.request('meal-prep-sync', async () => {
        const { data } = await cloud.auth.getSession()
        if (data.session) await exchange(data.session.user.id)
      })
    } while (again)
    set({ status: 'idle', at: Date.now() })
  } catch (e) {
    if (navigator.onLine) console.warn('Sync failed', e)
    set({ status: navigator.onLine ? 'failed' : 'offline' })
  } finally { running = false }
}

export function startSync() {
  let timer: ReturnType<typeof setTimeout> | undefined
  onLocalChange(() => { clearTimeout(timer); timer = setTimeout(syncNow, PAUSE) })
  cloud.auth.onAuthStateChange((event, session) => {
    const email = session?.user.email ?? null
    const changed = email !== state.email
    set({ email, ...(event === 'PASSWORD_RECOVERY' && { newPassword: true }), ...(!email && { status: 'idle', at: null }) })
    if (event === 'PASSWORD_RECOVERY') window.location.hash = '#/settings'
    // Supabase holds a lock while this runs, so asking it for anything has to wait.
    if (email && changed) setTimeout(syncNow)
  })
  window.addEventListener('online', () => void syncNow())
  // On the way out too: a phone may stop the app before the pause is over.
  document.addEventListener('visibilitychange', () => void syncNow())
  setInterval(() => { if (!document.hidden) void syncNow() }, EVERY)
}
