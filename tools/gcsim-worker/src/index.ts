/**
 * A shared sim's config for the site's Import from gcsim: `GET /api/gcsim/{site}/{key}` (`gcsim`:
 * gcsim.app's share, `kqm`: sim.kqm.gg's) answers `{ config }`, the config the share was run with,
 * or `{ error }` (`not_found`, `busy`, `upstream_fail`). gcsim.app's API sends no CORS headers, so
 * the page cannot read it itself. A share does not change once made: each answer is kept in the
 * Cloudflare cache for a day, and visitors are limited per minute. Keys are not logged.
 */
interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>
}
interface Env {
  LIMITER?: RateLimit
}
interface Context {
  waitUntil(promise: Promise<unknown>): void
}

const ORIGINS = [
  'https://stellaroptimizer.com',
  'https://www.stellaroptimizer.com',
  'https://gi-beta73.github.io',
]
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/
const PATH = /^\/(?:api\/)?gcsim\/(gcsim|kqm)\/([A-Za-z0-9_-]{1,150})\/?$/
const SHARES = {
  gcsim: 'https://gcsim.app/api/share/',
  kqm: 'https://sim.kqm.gg/api/share/',
} as const
const USER_AGENT = 'StellarOptimizer/1.0 (+https://stellaroptimizer.com)'
/** A day: a share's config does not change */
const TTL = 86_400
/** A config's characters at most (gcsim's are a few thousand) */
const MAX_CONFIG = 200_000

const allowed = (origin: string | null) =>
  !!origin && (ORIGINS.includes(origin) || LOCAL.test(origin))
function cors(origin: string | null) {
  return {
    'Access-Control-Allow-Origin': allowed(origin) ? origin! : ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}
const reply = (
  status: number,
  body: string,
  origin: string | null,
  maxAge = 0
) =>
  new Response(body, {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': maxAge ? `public, max-age=${maxAge}` : 'no-store',
      ...cors(origin),
    },
  })
const fail = (status: number, error: string, origin: string | null) =>
  reply(status, JSON.stringify({ error }), origin)

async function sha256(value: string) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value)
  )
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

export default {
  async fetch(request: Request, env: Env, ctx: Context): Promise<Response> {
    const origin = request.headers.get('Origin')
    const match = PATH.exec(new URL(request.url).pathname)
    if (!match) return new Response('Not found', { status: 404 })
    if (request.method === 'OPTIONS')
      return new Response(null, { status: 204, headers: cors(origin) })
    if (request.method !== 'GET') return fail(405, 'method', origin)
    const [, site, key] = match as unknown as [
      string,
      keyof typeof SHARES,
      string,
    ]

    const cache = (caches as unknown as { default: Cache }).default
    const cacheKey = new Request(
      `https://stellaroptimizer.com/api/gcsim/${site}/${key}`
    )
    const hit = await cache.match(cacheKey)
    if (hit) return reply(200, await hit.text(), origin, TTL)

    const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown'
    if (env.LIMITER) {
      const { success } = await env.LIMITER.limit({ key: await sha256(ip) })
      if (!success) return fail(429, 'busy', origin)
    }

    let response: Response
    try {
      response = await fetch(SHARES[site] + encodeURIComponent(key), {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(20_000),
      })
    } catch {
      return fail(504, 'upstream_fail', origin)
    }
    if (response.status === 404 || response.status === 410)
      return fail(404, 'not_found', origin)
    if (!response.ok) return fail(502, 'upstream_fail', origin)
    const data = (await response.json().catch(() => undefined)) as
      | { config_file?: unknown }
      | undefined
    const config = data?.config_file
    if (typeof config !== 'string' || !config.trim())
      return fail(502, 'upstream_fail', origin)
    const body = JSON.stringify({ config: config.slice(0, MAX_CONFIG) })
    ctx.waitUntil(
      cache.put(
        cacheKey,
        new Response(body, {
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': `public, max-age=${TTL}`,
          },
        })
      )
    )
    return reply(200, body, origin, TTL)
  },
}
