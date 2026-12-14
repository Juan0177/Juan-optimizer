import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import worker from './index'

describe('gcsim-worker', () => {
  let cacheStore: Map<string, Response>
  let pending: Promise<unknown>[]
  const ctx = {
    waitUntil: (p: Promise<unknown>) => {
      pending.push(p)
    },
  }

  beforeEach(() => {
    cacheStore = new Map()
    pending = []
    vi.stubGlobal('caches', {
      default: {
        match: async (req: Request) => cacheStore.get(req.url)?.clone(),
        put: async (req: Request, res: Response) => {
          cacheStore.set(req.url, res.clone())
        },
      },
    })
  })

  afterEach(async () => {
    await Promise.allSettled(pending)
    vi.unstubAllGlobals()
  })

  it('rejects disallowed Origins with 403 before touching upstream or rate limiter', async () => {
    const fetchMock = vi.fn()
    const limiter = { limit: vi.fn(async () => ({ success: true })) }
    vi.stubGlobal('fetch', fetchMock)

    const res = await worker.fetch(
      new Request('https://stellaroptimizer.com/api/gcsim/gcsim/abc123', {
        headers: { Origin: 'https://evil.example' },
      }),
      { LIMITER: limiter },
      ctx
    )
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'forbidden' })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(limiter.limit).not.toHaveBeenCalled()
  })

  it('allows production, beta74, and localhost Origins, and includes CORS headers on 404 paths', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ config_file: 'bennett burst;' }), {
          status: 200,
        })
    )
    vi.stubGlobal('fetch', fetchMock)

    for (const origin of [
      'https://stellaroptimizer.com',
      'https://gi-beta74.github.io',
      'http://localhost:4200',
    ]) {
      const ok = await worker.fetch(
        new Request('https://stellaroptimizer.com/api/gcsim/gcsim/okkey', {
          headers: { Origin: origin },
        }),
        {},
        ctx
      )
      await Promise.all(pending)
      expect(ok.status).toBe(200)
      expect(ok.headers.get('Access-Control-Allow-Origin')).toBe(origin)

      const badPath = await worker.fetch(
        new Request(
          `https://stellaroptimizer.com/api/gcsim/gcsim/${'a'.repeat(160)}`,
          { headers: { Origin: origin } }
        ),
        {},
        ctx
      )
      expect(badPath.status).toBe(404)
      expect(badPath.headers.get('Access-Control-Allow-Origin')).toBe(origin)
    }
  })

  it('negatively caches 404/410 responses to avoid repeated upstream hits', async () => {
    const fetchMock = vi.fn(
      async () => new Response('missing', { status: 404 })
    )
    vi.stubGlobal('fetch', fetchMock)

    for (let i = 0; i < 3; i++) {
      const res = await worker.fetch(
        new Request('https://stellaroptimizer.com/api/gcsim/gcsim/missingkey'),
        {},
        ctx
      )
      await Promise.all(pending)
      expect(res.status).toBe(404)
      expect(await res.json()).toEqual({ error: 'not_found' })
    }
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('passes redirect: error and enforces rate limits', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ config_file: 'xiangling skill;' }), {
          status: 200,
        })
    )
    vi.stubGlobal('fetch', fetchMock)

    const limited = await worker.fetch(
      new Request('https://stellaroptimizer.com/api/gcsim/kqm/rate1'),
      { LIMITER: { limit: async () => ({ success: false }) } },
      ctx
    )
    expect(limited.status).toBe(429)
    expect(fetchMock).not.toHaveBeenCalled()

    const ok = await worker.fetch(
      new Request('https://stellaroptimizer.com/api/gcsim/kqm/rate2'),
      { LIMITER: { limit: async () => ({ success: true }) } },
      ctx
    )
    expect(ok.status).toBe(200)
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ redirect: 'error' })
  })

  it('truncates oversized configs cleanly at a newline with truncated: true and rejects huge bodies', async () => {
    const bigConfig = 'xiangling attack;\n'.repeat(15_000)
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('/oversizedbody')) {
          return new Response('x', {
            status: 200,
            headers: { 'Content-Length': String(20 * 1024 * 1024) },
          })
        }
        return new Response(JSON.stringify({ config_file: bigConfig }), {
          status: 200,
        })
      })
    )

    const trimmed = await worker.fetch(
      new Request('https://stellaroptimizer.com/api/gcsim/gcsim/bigcfg'),
      {},
      ctx
    )
    expect(trimmed.status).toBe(200)
    const body = (await trimmed.json()) as {
      config: string
      truncated?: boolean
    }
    expect(body.truncated).toBe(true)
    expect(body.config.length).toBeLessThanOrEqual(200_000)
    expect(body.config.endsWith('xiangling attack;')).toBe(true)

    const tooBig = await worker.fetch(
      new Request('https://stellaroptimizer.com/api/gcsim/gcsim/oversizedbody'),
      {},
      ctx
    )
    expect(tooBig.status).toBe(502)
  })
})
