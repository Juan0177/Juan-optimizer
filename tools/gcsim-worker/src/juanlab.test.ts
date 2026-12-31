// juanlab: the Worker as juanlab.toml sets it up, for Juan-optimizer alone
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import worker from './index'

const toml = readFileSync(resolve(__dirname, '../juanlab.toml'), 'utf8')
const SITE = /^SITE = "(.+)"$/m.exec(toml)![1]
const API = 'https://juanlab-gcsim.example.workers.dev/gcsim'
const from = (origin: string) =>
  worker.fetch(
    new Request(`${API}/gcsim/abc`, { headers: { Origin: origin } }),
    { SITE },
    { waitUntil: () => undefined }
  )

let asked: [string, RequestInit][]
let kept: string[]
beforeEach(() => {
  asked = []
  kept = []
  vi.stubGlobal('caches', {
    default: {
      match: async ({ url }: Request) => void kept.push(url),
      put: async () => undefined,
    },
  })
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    asked.push([url, init])
    return Response.json({ config_file: 'bennett burst;' })
  })
})
afterEach(() => vi.unstubAllGlobals())

it('answers our site, and tells Stellar nothing', async () => {
  const answer = await from('https://juan0177.github.io')
  expect(answer.status).toBe(200)
  expect(answer.headers.get('Access-Control-Allow-Origin')).toBe(
    'https://juan0177.github.io'
  )
  expect(await answer.json()).toEqual({ config: 'bennett burst;' })
  expect(asked.map(([url]) => url)).toEqual(['https://gcsim.app/api/share/abc'])
  expect(JSON.stringify([asked, kept])).not.toMatch(/stellar/i)
})

it.each([
  'https://stellaroptimizer.com',
  'http://localhost:4200',
])('answers no other site: %s', async (origin) => {
  expect((await from(origin)).status).toBe(403)
  expect(asked).toEqual([])
})
