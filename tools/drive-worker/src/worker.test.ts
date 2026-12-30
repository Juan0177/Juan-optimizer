import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import worker, { type Env } from './index'
import { seal } from './seal'

const SITE = 'https://stellaroptimizer.com'
const API = `${SITE}/api/drive`
const APPDATA = 'https://www.googleapis.com/auth/drive.appdata'
const KEY = 'a key only this browser has'
const env: Env = {
  GOOGLE_CLIENT_ID: 'client',
  GOOGLE_CLIENT_SECRET: 'secret',
  SEAL_KEY: 'seal',
}

const hash = async (text: string) =>
  Buffer.from(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  ).toString('hex')

/** What Google was asked, and what it answers next */
let asked: Record<string, string>[]
let answer: () => Response
beforeEach(() => {
  asked = []
  answer = () =>
    Response.json({
      access_token: 'access',
      refresh_token: 'refresh',
      expires_in: 3599,
      scope: APPDATA,
    })
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    expect(url).toBe('https://oauth2.googleapis.com/token')
    asked.push(Object.fromEntries(init.body as URLSearchParams))
    return answer()
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const get = (path: string, query: Record<string, string>, own = env) =>
  worker.fetch(new Request(`${API}/${path}?${new URLSearchParams(query)}`), own)
function post(body: unknown, origin: string | null = SITE, own = env) {
  const text = JSON.stringify(body)
  return worker.fetch(
    new Request(`${API}/token`, {
      method: 'POST',
      headers: {
        'Content-Length': String(text.length),
        ...(origin && { Origin: origin }),
      },
      body: text,
    }),
    own
  )
}
const goesTo = (response: Response) => {
  expect(response.status).toBe(302)
  return new URL(response.headers.get('Location')!)
}
/** What the site is told when the browser is back there */
const told = (response: Response) => {
  const { origin, hash: route } = goesTo(response)
  const [path, query] = route.split('?')
  expect(path).toBe('#/setting')
  return { site: origin, ...Object.fromEntries(new URLSearchParams(query)) }
}
async function stateFor(site = SITE, own = env) {
  const started = await get('start', { site, check: await hash(KEY) }, own)
  return goesTo(started).searchParams.get('state')!
}

it('goes to Google and back with access that only this browser can use', async () => {
  const started = goesTo(
    await get('start', { site: SITE, check: await hash(KEY) })
  )
  expect(started.origin).toBe('https://accounts.google.com')
  const { state, ...query } = Object.fromEntries(started.searchParams)
  expect(query).toEqual({
    client_id: 'client',
    redirect_uri: `${API}/callback`,
    response_type: 'code',
    scope: APPDATA,
    access_type: 'offline',
    prompt: 'consent',
  })

  const { site, drive: grant } = told(
    await get('callback', { state, code: 'code', scope: APPDATA })
  ) as Record<string, string>
  expect(site).toBe(SITE)
  expect(grant).not.toContain('refresh')
  expect(asked).toEqual([
    {
      client_id: 'client',
      client_secret: 'secret',
      grant_type: 'authorization_code',
      code: 'code',
      redirect_uri: `${API}/callback`,
    },
  ])

  const given = await post({ grant, key: KEY })
  expect(given.status).toBe(200)
  expect(given.headers.get('Access-Control-Allow-Origin')).toBe(SITE)
  expect(await given.json()).toEqual({ token: 'access', expiresIn: 3599 })
  expect(asked[1]).toMatchObject({
    grant_type: 'refresh_token',
    refresh_token: 'refresh',
  })

  expect((await post({ grant, key: 'another key' })).status).toBe(401)
  const other = grant[40] === 'A' ? 'B' : 'A'
  const changed = `${grant.slice(0, 40)}${other}${grant.slice(41)}`
  expect((await post({ grant: changed, key: KEY })).status).toBe(401)
  expect((await post({ grant: state, key: KEY })).status).toBe(401)
  expect(asked).toHaveLength(2)
})

it('uses no sign-in for what a browser asks ahead of its service worker', async () => {
  const query = new URLSearchParams({
    state: await stateFor(),
    code: 'code',
    scope: APPDATA,
  })
  const ahead = await worker.fetch(
    new Request(`${API}/callback?${query}`, {
      headers: { 'Service-Worker-Navigation-Preload': 'true' },
    }),
    env
  )
  expect(ahead.status).toBe(204)
  expect(asked).toHaveLength(0)
})

it('tells the site why a sign-in gave no access', async () => {
  const state = await stateFor('https://gi-beta73.github.io')
  const back = (query: Record<string, string>) =>
    get('callback', { state, ...query }).then(told)
  const beta = { site: 'https://gi-beta73.github.io' }
  expect(await back({ error: 'access_denied' })).toEqual({
    ...beta,
    'drive-error': 'denied',
  })
  expect(await back({ error: 'server_error' })).toEqual({
    ...beta,
    'drive-error': 'failed',
  })
  answer = () =>
    Response.json({ access_token: 'a', refresh_token: 'r', scope: 'openid' })
  expect(await back({ code: 'code' })).toEqual({
    ...beta,
    'drive-error': 'scope',
  })
  answer = () => Response.json({ error: 'invalid_grant' }, { status: 400 })
  expect(await back({ code: 'code' })).toEqual({
    ...beta,
    'drive-error': 'failed',
  })
  vi.useFakeTimers({ now: Date.now() + 61 * 60_000 })
  expect(await back({ code: 'code' })).toEqual({
    ...beta,
    'drive-error': 'expired',
  })
})

it('goes only to the site', async () => {
  const check = await hash(KEY)
  for (const query of [
    { site: 'https://example.com', check },
    { site: 'https://stellaroptimizer.com.example.com', check },
    { site: 'http://localhost:4200', check },
    { site: SITE, check: 'short' },
    { check },
  ] as Record<string, string>[])
    expect((await get('start', query)).status).toBe(400)
  const other = await seal(
    'state',
    { site: SITE, check, until: Date.now() + 1000 },
    'another seal'
  )
  expect((await get('callback', { state: other, code: 'c' })).status).toBe(400)
  expect((await get('callback', { code: 'c' })).status).toBe(400)
  expect(asked).toEqual([])

  const local = { ...env, LOCAL: 'http://localhost:8789' }
  const started = goesTo(
    await get('start', { site: 'http://localhost:4200', check }, local)
  )
  expect(started.searchParams.get('redirect_uri')).toBe(
    'http://localhost:8789/api/drive/callback'
  )
})

it('says when the access has ended, and when Google only has a problem', async () => {
  const { drive: grant } = told(
    await get('callback', { state: await stateFor(), code: 'code' })
  ) as Record<string, string>
  answer = () => Response.json({ error: 'invalid_grant' }, { status: 400 })
  expect((await post({ grant, key: KEY })).status).toBe(401)
  answer = () => new Response('<html>', { status: 503 })
  expect((await post({ grant, key: KEY })).status).toBe(502)
  answer = () => {
    throw new TypeError('No connection')
  }
  expect((await post({ grant, key: KEY })).status).toBe(502)
})

it('answers only the site, and not too often', async () => {
  expect((await post({}, 'https://example.com')).status).toBe(403)
  expect((await post({}, null)).status).toBe(403)
  expect((await post({ grant: 1 })).status).toBe(400)
  expect((await post({ grant: 'x'.repeat(9000), key: KEY })).status).toBe(413)
  const LIMITER = { limit: vi.fn(async () => ({ success: false })) }
  expect((await post({}, SITE, { ...env, LIMITER })).status).toBe(429)
  const back = { state: await stateFor(), code: 'code' }
  expect(told(await get('callback', back, { ...env, LIMITER }))).toEqual({
    site: SITE,
    'drive-error': 'failed',
  })
  expect(asked).toEqual([])
  const options = await worker.fetch(
    new Request(`${API}/token`, {
      method: 'OPTIONS',
      headers: { Origin: SITE },
    }),
    env
  )
  expect(options.status).toBe(204)
  expect(options.headers.get('Access-Control-Allow-Headers')).toBe(
    'Content-Type'
  )
  expect((await worker.fetch(new Request(`${API}/other`), env)).status).toBe(
    404
  )
})
