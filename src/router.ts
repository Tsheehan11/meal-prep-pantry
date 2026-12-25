import { useSyncExternalStore } from 'react'

// Routes live after the #, so the app works from any folder on a static host.
// Links in sign-in emails put something else there, which src/cloud.ts reads.
const read = () => (window.location.hash.startsWith('#/') ? window.location.hash.slice(1) : '/')
const subscribe = (f: () => void) => { window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f) }

export function useRoute() {
  const [path, query = ''] = useSyncExternalStore(subscribe, read).split('?')
  return { parts: path.split('/').filter(Boolean), query: new URLSearchParams(query) }
}
export const go = (to: string, replace = false) => {
  if (replace) window.location.replace(`#${to}`)
  else window.location.hash = to
}
