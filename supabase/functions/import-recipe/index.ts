// Fetches a recipe page for the app, because browsers don't let one website read another.
// Supabase checks the signature of the sign-in token before this runs (verify_jwt).
import { isPublicIp, publicUrl } from './address.ts'
import { findRecipe } from './extract.ts'

const MAX_BYTES = 5_000_000
const TIMEOUT = 15_000

/** What went wrong. The app turns it into a sentence. */
type Problem = 'address' | 'unreachable' | 'refused' | 'missing' | 'no-recipe'
class Stop extends Error { constructor(readonly problem: Problem) { super(problem) } }

async function check(url: URL | null): Promise<URL> {
  if (!url) throw new Stop('address')
  const found = await Promise.all((['A', 'AAAA'] as const).map((type) => Deno.resolveDns(url.hostname, type).catch(() => [] as string[])))
  const ips = found.flat()
  if (!ips.length) throw new Stop('unreachable')
  if (!ips.every(isPublicIp)) throw new Stop('address')
  return url
}

async function read(res: Response) {
  const parts: Uint8Array[] = []
  let size = 0
  for await (const part of res.body ?? []) {
    parts.push(part)
    if ((size += part.length) > MAX_BYTES) break
  }
  const bytes = new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer())
  const charset = res.headers.get('content-type')?.match(/charset=["']?([\w-]+)/i)?.[1] ?? 'utf-8'
  try { return new TextDecoder(charset).decode(bytes) } catch { return new TextDecoder().decode(bytes) }
}

async function load(address: string) {
  const signal = AbortSignal.timeout(TIMEOUT)
  let url = await check(publicUrl(address.trim()))
  for (let hop = 0; hop < 6; hop++) {
    const res = await fetch(url, { redirect: 'manual', signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; RecipeImporter/1.0)', Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en' } })
    const next = res.status >= 300 && res.status < 400 && res.headers.get('location')
    if (next) { await res.body?.cancel(); url = await check(publicUrl(next, url.href)); continue }
    if (!res.ok) { await res.body?.cancel(); throw new Stop(res.status === 404 || res.status === 410 ? 'missing' : res.status >= 500 && res.status !== 503 ? 'unreachable' : 'refused') }
    const recipe = findRecipe(await read(res))
    if (!recipe) throw new Stop('no-recipe')
    return { url: url.href, recipe }
  }
  throw new Stop('unreachable')
}

/** The public app key also passes Supabase's check, so ask for a signed-in person here. */
function signedIn(req: Request) {
  try {
    const body = req.headers.get('authorization')!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(body)).role === 'authenticated'
  } catch { return false }
}

Deno.serve(async (req) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': req.headers.get('access-control-request-headers') ?? 'authorization, apikey, content-type, x-client-info',
  }
  const reply = (body: unknown, status = 200) => Response.json(body, { status, headers })
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (!signedIn(req)) return reply({ problem: 'sign-in' }, 401)
  const { url } = await req.json().catch(() => ({}))
  if (typeof url !== 'string' || url.length > 2000) return reply({ problem: 'address' })
  try { return reply(await load(url)) } catch (e) { return reply({ problem: e instanceof Stop ? e.problem : 'unreachable' }) }
})
