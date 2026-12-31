// juanlab: the Worker as juanlab.toml sets it up, for Juan-optimizer alone
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
// biome-ignore lint/style/noRestrictedImports: this folder has no aliases of the libraries
import { DRIVE_WORKER, isLocal } from '../../../libs/gi/drive-sync/src/juanlab'
import worker, { type Env } from './index'

const toml = readFileSync(resolve(__dirname, '../juanlab.toml'), 'utf8')
const setting = (name: string) =>
  new RegExp(`^${name} = "(.+)"$`, 'm').exec(toml)![1]
const env: Env = {
  GOOGLE_CLIENT_ID: 'client',
  GOOGLE_CLIENT_SECRET: 'secret',
  SEAL_KEY: 'seal',
  SITE: setting('SITE'),
  ADDRESS: setting('ADDRESS'),
}
const ORIGIN = 'https://juan0177.github.io'
const API = `${env.ADDRESS}/api/drive`
const KEY = 'a key only this browser has'
const APPDATA = 'https://www.googleapis.com/auth/drive.appdata'

const hash = async (text: string) =>
  Buffer.from(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  ).toString('hex')
const start = async (site: string, own = env) =>
  worker.fetch(
    new Request(
      `${API}/start?${new URLSearchParams({ site, check: await hash(KEY) })}`
    ),
    own
  )
const locationOf = (response: Response) =>
  new URL(response.headers.get('Location')!)
const token = (origin: string, body: unknown) => {
  const text = JSON.stringify(body)
  return worker.fetch(
    new Request(`${API}/token`, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Length': String(text.length) },
      body: text,
    }),
    env
  )
}

let asked: Record<string, string>[]
beforeEach(() => {
  asked = []
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    asked.push(Object.fromEntries(init.body as URLSearchParams))
    return Response.json({
      access_token: 'access',
      refresh_token: 'refresh',
      expires_in: 3599,
      scope: APPDATA,
    })
  })
})
afterEach(() => vi.unstubAllGlobals())

it('is where the site looks for it', () => {
  expect(DRIVE_WORKER).toBe(API)
  expect(isLocal('juan0177.github.io')).toBe(false)
})

it('goes to Google and back to the site in its folder', async () => {
  const google = locationOf(await start(ORIGIN))
  expect(google.searchParams.get('redirect_uri')).toBe(`${API}/callback`)
  const state = google.searchParams.get('state')!
  const back = await worker.fetch(
    new Request(
      `${API}/callback?${new URLSearchParams({ state, code: 'code' })}`
    ),
    env
  )
  expect(asked[0]['redirect_uri']).toBe(`${API}/callback`)
  const home = locationOf(back)
  expect(home.origin + home.pathname).toBe(`${ORIGIN}/Juan-optimizer/`)
  const [route, query] = home.hash.split('?')
  expect(route).toBe('#/setting')
  const grant = new URLSearchParams(query).get('drive')!

  const given = await token(ORIGIN, { grant, key: KEY })
  expect(given.status).toBe(200)
  expect(given.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
  expect(await given.json()).toEqual({ token: 'access', expiresIn: 3599 })
  expect((await token(ORIGIN, { grant, key: 'another' })).status).toBe(401)
})

it('says in the site what went wrong at Google', async () => {
  const state = locationOf(await start(ORIGIN)).searchParams.get('state')!
  const back = await worker.fetch(
    new Request(
      `${API}/callback?${new URLSearchParams({ state, error: 'access_denied' })}`
    ),
    env
  )
  expect(locationOf(back).href).toBe(`${env.SITE}/#/setting?drive-error=denied`)
})

it.each([
  'https://stellaroptimizer.com',
  'https://example.github.io',
  'http://localhost:4200',
])('serves no other site: %s', async (site) => {
  expect((await start(site)).status).toBe(400)
  expect((await token(site, {})).status).toBe(403)
})
