// Keeps the importer to public websites, so it can't be used to look inside a private network.

/** Reads what someone typed or pasted as a web address. Null when it can't be a public website. */
export function publicUrl(text: string, base?: string): URL | null {
  let url: URL
  try { url = new URL(base || /^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`, base) } catch { return null }
  const host = url.hostname.replace(/\.$/, '').toLowerCase()
  const named = /\.[a-z][a-z\d-]*$/.test(host) && !/\.(local|localhost|internal|intranet|lan|home|corp|arpa|test|invalid|onion)$/.test(host)
  return named && /^https?:$/.test(url.protocol) && !url.port && !url.username && !url.password ? url : null
}

export function isPublicIp(ip: string): boolean {
  if (ip.includes(':')) {
    const [a, b] = ip.toLowerCase().split(':').map((h) => parseInt(h || '0', 16))
    // 2000::/3 is the public range. Left out: Teredo and 6to4, which can wrap a private address, and documentation.
    return a >= 0x2000 && a <= 0x3fff && a !== 0x2002 && !(a === 0x2001 && (b === 0 || b === 0xdb8))
  }
  const p = ip.split('.').map(Number)
  if (p.length !== 4 || p.some((n) => !(n >= 0 && n <= 255))) return false
  const [a, b, c] = p
  return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || (b === 0 && c === 0))) || (a === 198 && (b === 18 || b === 19)))
}
