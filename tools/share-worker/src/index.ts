/**
 * Short links to teams (the site's half is libs/gi/ui/src/util/teamShare.ts):
 *
 * - `POST /api/share` with a team link's data (`z.…`, docs/import-spec.html) answers `{ id, url }`.
 *   Any site may ask.
 * - `GET /api/share/<id>` answers with that data.
 * - `GET /t/<id>` shows a chat what the link is, and sends a browser on to the team in the site.
 *
 * The visitor's address limits how many links one can make and is not kept.
 */
import { linkPage } from './page'
import type { Database, Site } from './store'
import { isId, keepTeam, keptInBrief, noteOpened, teamData } from './store'
import { teamInBrief } from './team'

export interface Env {
  DB: Database
  LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> }
}
interface Context {
  waitUntil(work: Promise<unknown>): void
}

const RELEASED = 'https://stellaroptimizer.com'
const SITES: [site: Site, origin: RegExp][] = [
  ['released', /^https:\/\/(www\.)?stellaroptimizer\.com$/],
  ['beta', /^https:\/\/gi-beta\d+\.github\.io$/],
  ['local', /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/],
]
const MAX_BODY = 200_000

const OPEN = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...OPEN,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  })

/** The body as text, or nothing when it is too long */
async function readBody(request: Request) {
  if (Number(request.headers.get('Content-Length')) > MAX_BODY) return undefined
  const reader = request.body?.getReader()
  if (!reader) return ''
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    size += value.byteLength
    if (size > MAX_BODY) {
      await reader.cancel()
      return undefined
    }
    text += decoder.decode(value, { stream: true })
  }
}

async function share(request: Request, env: Env) {
  const limited = await env.LIMITER?.limit({
    key: request.headers.get('CF-Connecting-IP') ?? 'unknown',
  })
  if (limited && !limited.success) return json(429, { error: 'busy' })
  const data = (await readBody(request))?.trim()
  if (data === undefined) return json(413, { error: 'size' })
  const team = await teamInBrief(data)
  if (!team) return json(400, { error: 'format' })
  const origin = request.headers.get('Origin') ?? ''
  const site = SITES.find(([, form]) => form.test(origin))?.[0] ?? 'other'
  const id = await keepTeam(env.DB, data, team, site)
  if (id === 'full') return json(503, { error: 'full' })
  // (the other sites' own pages only: this one knows released characters alone)
  const url =
    site === 'beta' || site === 'local'
      ? `${origin}/#/t/${id}`
      : `${RELEASED}/t/${id}`
  return json(200, { id, url })
}

async function sharedTeam(id: string, env: Env, context: Context) {
  const team = isId(id) ? await teamData(env.DB, id) : undefined
  if (!team) return json(404, { error: 'gone' })
  context.waitUntil(noteOpened(env.DB, id, team.opened))
  return new Response(team.data, {
    headers: {
      ...OPEN,
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex',
    },
  })
}

async function shortLink(id: string, env: Env) {
  if (!isId(id))
    return new Response(null, { status: 302, headers: { Location: '/' } })
  // (the page works without it: it only says what the link is)
  const team = await keptInBrief(env.DB, id).catch(() => undefined)
  return new Response(
    linkPage(id, team?.site === 'released' ? team : undefined),
    {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
        'Content-Security-Policy':
          "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'",
        'X-Content-Type-Options': 'nosniff',
        'X-Robots-Tag': 'noindex',
      },
    }
  )
}

export default {
  async fetch(request: Request, env: Env, context: Context): Promise<Response> {
    const { pathname } = new URL(request.url)
    const isRead = request.method === 'GET' || request.method === 'HEAD'
    const link = /^\/t\/([^/]*)\/?$/.exec(pathname)?.[1]
    if (link !== undefined && isRead) return shortLink(link, env)
    const [, , asked] = /^\/api\/share(\/([^/]+))?$/.exec(pathname) ?? [null]
    if (asked === undefined && pathname !== '/api/share')
      return new Response('Not found', { status: 404 })
    if (request.method === 'OPTIONS')
      return new Response(null, { status: 204, headers: OPEN })
    if (asked !== undefined && isRead) return sharedTeam(asked, env, context)
    if (asked === undefined && request.method === 'POST')
      return share(request, env)
    return json(405, { error: 'method' })
  },
}
