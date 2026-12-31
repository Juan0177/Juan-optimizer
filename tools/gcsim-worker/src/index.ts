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
  /** juanlab: another site's own Worker (juanlab.toml) serves that site only */
  SITE?: string
}
interface Context {
  waitUntil(promise: Promise<unknown>): void
}

const ORIGINS = [
  'https://stellaroptimizer.com',
  'https://www.stellaroptimizer.com',
]
const BETA = /^https:\/\/gi-beta\d+\.github\.io$/
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/
const PATH = /^\/(?:api\/)?gcsim\/(gcsim|kqm)\/([A-Za-z0-9_-]{1,150})\/?$/
const SHARES = {
  gcsim: 'https://gcsim.app/api/share/',
  kqm: 'https://sim.kqm.gg/api/share/',
} as const
const USER_AGENT = 'StellarOptimizer/1.0 (+https://stellaroptimizer.com)'
/** A day: a share's config does not change */
const TTL = 86_400
/** Two minutes: keep missing share lookups from hammering upstream */
const NEG_TTL = 120
/** A config's characters at most (gcsim's are a few thousand) */
const MAX_CONFIG = 200_000
/** Hard cap on upstream JSON body bytes to protect Worker memory */
const MAX_UPSTREAM_BYTES = 8 * 1024 * 1024

const allowed = (origin: string | null, { SITE }: Env) =>
  !!origin &&
  (SITE
    ? origin === new URL(SITE).origin
    : ORIGINS.includes(origin) || BETA.test(origin) || LOCAL.test(origin))
function cors(origin: string | null) {
  return {
    // (`fetch` below has refused any other origin)
    'Access-Control-Allow-Origin': origin ?? ORIGINS[0],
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

/** Read a response body as UTF-8 text up to `maxBytes`; returns `'too_large'` if exceeded */
async function readLimitedText(
  response: Response,
  maxBytes: number
): Promise<string | 'too_large'> {
  const length = Number(response.headers.get('Content-Length'))
  if (Number.isFinite(length) && length > maxBytes) {
    await response.body?.cancel().catch(() => undefined)
    return 'too_large'
  }
  const body = response.body
  if (!body) {
    const text = await response.text()
    return new TextEncoder().encode(text).byteLength > maxBytes
      ? 'too_large'
      : text
  }
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined)
        return 'too_large'
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const merged = new Uint8Array(total)
  let at = 0
  for (const chunk of chunks) {
    merged.set(chunk, at)
    at += chunk.byteLength
  }
  return new TextDecoder().decode(merged)
}

export default {
  async fetch(request: Request, env: Env, ctx: Context): Promise<Response> {
    const origin = request.headers.get('Origin')
    if (origin && !allowed(origin, env)) return fail(403, 'forbidden', null)
    const match = PATH.exec(new URL(request.url).pathname)
    if (!match) return fail(404, 'not_found', origin)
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
      `${new URL(request.url).origin}/api/gcsim/${site}/${key}`
    )
    const hit = await cache.match(cacheKey)
    if (hit) {
      const status = hit.status === 404 ? 404 : 200
      return reply(
        status,
        await hit.text(),
        origin,
        status === 404 ? NEG_TTL : TTL
      )
    }

    const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown'
    if (env.LIMITER) {
      const { success } = await env.LIMITER.limit({ key: await sha256(ip) })
      if (!success) return fail(429, 'busy', origin)
    }

    let response: Response
    try {
      response = await fetch(SHARES[site] + encodeURIComponent(key), {
        headers: {
          'User-Agent': env.SITE
            ? `Juan-optimizer/1.0 (+${env.SITE})`
            : USER_AGENT,
          Accept: 'application/json',
        },
        redirect: 'error',
        signal: AbortSignal.timeout(20_000),
      })
    } catch {
      return fail(504, 'upstream_fail', origin)
    }
    if (response.status === 404 || response.status === 410) {
      const body = JSON.stringify({ error: 'not_found' })
      ctx.waitUntil(
        cache.put(
          cacheKey,
          new Response(body, {
            status: 404,
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': `public, max-age=${NEG_TTL}`,
            },
          })
        )
      )
      return reply(404, body, origin, NEG_TTL)
    }
    if (!response.ok) return fail(502, 'upstream_fail', origin)
    let raw: string | 'too_large'
    try {
      raw = await readLimitedText(response, MAX_UPSTREAM_BYTES)
    } catch (error) {
      const name = error instanceof Error ? error.name : ''
      return fail(
        name === 'TimeoutError' || name === 'AbortError' ? 504 : 502,
        'upstream_fail',
        origin
      )
    }
    if (raw === 'too_large') return fail(502, 'upstream_fail', origin)
    let data: { config_file?: unknown } | undefined
    try {
      data = JSON.parse(raw) as { config_file?: unknown }
    } catch {
      return fail(502, 'upstream_fail', origin)
    }
    const config = data?.config_file
    if (typeof config !== 'string' || !config.trim())
      return fail(502, 'upstream_fail', origin)
    const truncated = config.length > MAX_CONFIG
    const cut = truncated ? config.lastIndexOf('\n', MAX_CONFIG) : -1
    const clipped = truncated
      ? config.slice(0, cut > 0 ? cut : MAX_CONFIG)
      : config
    const body = JSON.stringify(
      truncated ? { config: clipped, truncated: true } : { config: clipped }
    )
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
