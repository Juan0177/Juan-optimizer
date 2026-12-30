/**
 * What the site's pages tell of a visit (`UsagePost` of libs/gi/usage): `POST /api/usage` answers 204
 * once it is kept. Only names the site has (names.json), numbers and errors get in; the visitor's
 * address limits how much one can send and is not kept, nor is anything else that says who they are.
 */
import { isMachine, readAgent } from './agent'
import { problemsOf, visitOf } from './parse'
import type { Database } from './store'
import { storeVisit } from './store'
import { countDays, dayOf } from './totals'

interface Env {
  DB: Database
  LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> }
}

const PATH = '/api/usage'
const SITES: [site: string, origin: RegExp][] = [
  ['released', /^https:\/\/(www\.)?stellaroptimizer\.com$/],
  ['beta', /^https:\/\/gi-beta\d+\.github\.io$/],
  ['local', /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/],
]
/** What a browser lets a page that is going send */
const MAX_BODY = 64 * 1024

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

async function sha256(value: string) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value)
  )
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

function parsed(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text)
    return value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (new URL(request.url).pathname !== PATH)
      return new Response('Not found', { status: 404 })
    const origin = request.headers.get('Origin') ?? ''
    const site = SITES.find(([, form]) => form.test(origin))?.[0]
    if (!site) return new Response(null, { status: 403 })
    const answer = (status: number) =>
      new Response(null, {
        status,
        headers: {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400',
          'Cache-Control': 'no-store',
          Vary: 'Origin',
        },
      })
    if (request.method === 'OPTIONS') return answer(204)
    if (request.method !== 'POST') return answer(405)
    const agent = request.headers.get('User-Agent') ?? ''
    if (isMachine(agent)) return answer(204)

    const address = request.headers.get('CF-Connecting-IP') ?? 'unknown'
    const limited = await env.LIMITER?.limit({ key: await sha256(address) })
    if (limited && !limited.success) return answer(429)

    const text = await readBody(request)
    if (text === undefined) return answer(413)
    const post = parsed(text)
    const visit = visitOf(post['visit'])
    if (!visit) return answer(400)
    const { country } =
      (request as Request & { cf?: { country?: string } }).cf ?? {}
    const now = Date.now()
    await storeVisit(env.DB, visit, problemsOf(post['problems'], visit.build), {
      day: dayOf(now),
      minute: Math.floor(now / 60_000),
      site,
      country: /^[A-Z\d]{2}$/.test(country ?? '') ? country! : '',
      ...readAgent(agent, visit.device),
    })
    return answer(204)
  },

  async scheduled({ scheduledTime }: { scheduledTime: number }, env: Env) {
    await countDays(env.DB, scheduledTime)
  },
}
