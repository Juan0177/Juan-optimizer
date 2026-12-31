/**
 * The site's sign-in with Google Drive (its other half is libs/gi/drive-sync):
 *
 * - `GET /api/drive/start?site=<origin>&check=<hash>` sends the browser to Google.
 * - `GET /api/drive/callback`: Google sends it back; it goes on to the site's settings with
 *   `drive=<grant>` or `drive-error=denied|scope|expired|failed`.
 * - `POST /api/drive/token` with `{ grant, key }` answers `{ token, expiresIn }`, or 401 when the
 *   access has ended.
 *
 * Nothing is kept here. The grant is Google's refresh token, sealed together with the hash of a key
 * that only the browser that started has: without that key it is of no use to anybody.
 */
import {
  accessTokenFor,
  type GoogleEnv,
  refreshTokenFor,
  signInUrl,
} from './google'
import { seal, unseal } from './seal'

export interface Env extends GoogleEnv {
  SEAL_KEY: string
  /** On one's own computer: the Worker's address there. The site may be there too */
  LOCAL?: string
  /**
   * juanlab: another site's own Worker (juanlab.toml): where that site is, with its folder, and
   * where the Worker is. It then serves that site only
   */
  SITE?: string
  ADDRESS?: string
  LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> }
}

interface State {
  site: string
  check: string
  until: number
}
interface Grant {
  refresh: string
  check: string
}

const SITES = [
  'https://stellaroptimizer.com',
  'https://www.stellaroptimizer.com',
  'https://gi-beta73.github.io',
]
const LOCAL_SITE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/
const CHECK = /^[0-9a-f]{64}$/
/** How long one may take at Google */
const SIGN_IN_TIME = 60 * 60_000
const MAX_BODY = 8 * 1024

const isSite = (origin: string | null, env: Env): origin is string =>
  !!origin &&
  ((env.SITE ? [new URL(env.SITE).origin] : SITES).includes(origin) ||
    (!!env.LOCAL && LOCAL_SITE.test(origin)))
/** juanlab: a site's address with its folder: GitHub Pages serves ours in one (`/Juan-optimizer`) */
const homeOf = (site: string, { SITE }: Env) =>
  SITE && new URL(SITE).origin === site ? SITE.replace(/\/+$/, '') : site

async function sha256(value: string) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value)
  )
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

const goTo = (address: string) =>
  new Response(null, {
    status: 302,
    headers: {
      Location: address,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    },
  })
const backTo = (home: string, answer: Record<string, string>) =>
  goTo(`${home}/#/setting?${new URLSearchParams(answer)}`)
const plain = (status: number, text: string) =>
  new Response(text, { status, headers: { 'Cache-Control': 'no-store' } })

async function start({ searchParams }: URL, env: Env, redirect: string) {
  const site = searchParams.get('site')
  const check = searchParams.get('check') ?? ''
  if (!isSite(site, env) || !CHECK.test(check)) return plain(400, 'Bad request')
  const state: State = { site, check, until: Date.now() + SIGN_IN_TIME }
  return goTo(
    signInUrl(env, redirect, await seal('state', state, env.SEAL_KEY))
  )
}

async function callback(
  { searchParams }: URL,
  env: Env,
  redirect: string,
  request: Request
) {
  const state = await unseal<State>(
    'state',
    searchParams.get('state') ?? '',
    env.SEAL_KEY
  )
  if (!state) return plain(400, 'Bad request')
  const { check, until } = state
  const site = homeOf(state.site, env)
  if (until < Date.now()) return backTo(site, { 'drive-error': 'expired' })
  const code = searchParams.get('code')
  if (!code) {
    const isDenied = searchParams.get('error') === 'access_denied'
    return backTo(site, { 'drive-error': isDenied ? 'denied' : 'failed' })
  }
  if (await isTooMany(request, env))
    return backTo(site, { 'drive-error': 'failed' })
  const answer = await refreshTokenFor(env, redirect, code)
  if ('problem' in answer)
    return backTo(site, { 'drive-error': answer.problem })
  const grant: Grant = { refresh: answer.refresh, check }
  return backTo(site, { drive: await seal('grant', grant, env.SEAL_KEY) })
}

async function token(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get('Origin')
  if (!isSite(origin, env)) return plain(403, 'Forbidden')
  const answer = (status: number, body?: unknown) =>
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '86400',
        'Cache-Control': 'no-store',
        'Content-Type': 'application/json',
        Vary: 'Origin',
      },
    })
  if (request.method === 'OPTIONS') return answer(204)
  if (request.method !== 'POST') return answer(405, { error: 'method' })
  if (await isTooMany(request, env)) return answer(429, { error: 'busy' })
  const length = request.headers.get('Content-Length')
  if (!length || Number(length) > MAX_BODY)
    return answer(413, { error: 'size' })
  const asked: { grant?: unknown; key?: unknown } | undefined = await request
    .json()
    .catch(() => undefined)
  if (typeof asked?.grant !== 'string' || typeof asked.key !== 'string')
    return answer(400, { error: 'form' })
  const grant = await unseal<Grant>('grant', asked.grant, env.SEAL_KEY)
  if (!grant || grant.check !== (await sha256(asked.key)))
    return answer(401, { error: 'signin' })
  const given = await accessTokenFor(env, grant.refresh)
  if ('token' in given) return answer(200, given)
  return given.hasEnded
    ? answer(401, { error: 'signin' })
    : answer(502, { error: 'google' })
}

/** Whether an address asks too much of Google through here */
async function isTooMany(request: Request, env: Env) {
  if (!env.LIMITER) return false
  const address = request.headers.get('CF-Connecting-IP') ?? 'unknown'
  const { success } = await env.LIMITER.limit({ key: await sha256(address) })
  return !success
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const path = /^\/api\/drive\/(start|callback|token)$/.exec(
      url.pathname
    )?.[1]
    if (!path) return plain(404, 'Not found')
    // (a browser with the site's service worker asks twice, once ahead of it: Google's code works once)
    if (request.headers.has('Service-Worker-Navigation-Preload'))
      return new Response(null, { status: 204 })
    if (path === 'token') return token(request, env)
    if (request.method !== 'GET') return plain(405, 'Method not allowed')
    const redirect = `${env.LOCAL ?? env.ADDRESS ?? SITES[0]}/api/drive/callback`
    return (path === 'start' ? start : callback)(url, env, redirect, request)
  },
}
