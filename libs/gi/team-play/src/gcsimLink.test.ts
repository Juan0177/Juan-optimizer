import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchGcsimConfig, gcsimLinkOf, production } from './gcsimLink'

afterEach(() => vi.unstubAllGlobals())

describe('gcsim share links', () => {
  it('reads gcsim.app’s, sim.kqm.gg’s and KQM database links, alone', () => {
    expect(gcsimLinkOf(' https://gcsim.app/sh/gpHbNkdRwkc9 \n')).toEqual({
      site: 'gcsim',
      key: 'gpHbNkdRwkc9',
      host: 'gcsim.app',
    })
    expect(gcsimLinkOf('https://gcsim.app/v3/viewer/share/abc_D-1')?.key).toBe(
      'abc_D-1'
    )
    expect(gcsimLinkOf('https://sim.kqm.gg/sh/kqm-12ab?x=1')).toMatchObject({
      site: 'kqm',
      key: 'kqm-12ab',
    })
    expect(
      gcsimLinkOf('https://sim.kqm.gg/v3/viewer/share/kqm-v3_id')
    ).toMatchObject({
      site: 'kqm',
      key: 'kqm-v3_id',
      host: 'sim.kqm.gg',
    })
    expect(
      gcsimLinkOf('https://db.kqm.gg/db/kqm-f5bbfb3f-8750-464f-90f7')
    ).toMatchObject({ site: 'kqmdb', key: 'kqm-f5bbfb3f-8750-464f-90f7' })
    // (a link inside a config, another site, or no key: no link)
    expect(gcsimLinkOf('# https://gcsim.app/sh/abc\nxl skill;')).toBeUndefined()
    expect(gcsimLinkOf('https://example.com/sh/abc')).toBeUndefined()
    expect(gcsimLinkOf('https://gcsim.app/sh/')).toBeUndefined()
  })

  it('loads a share through the site’s Worker, and a KQM database entry from KQM', async () => {
    const fetch = vi.fn(async (url: string) =>
      url.startsWith('https://db.kqm.gg/')
        ? new Response(
            JSON.stringify({ data: [{ _id: 'kqm-1', config: 'xl skill;' }] })
          )
        : new Response(JSON.stringify({ config: 'bennett burst;' }))
    )
    vi.stubGlobal('fetch', fetch)
    expect(
      await fetchGcsimConfig(gcsimLinkOf('https://gcsim.app/sh/abc')!)
    ).toEqual({ config: 'bennett burst;' })
    // (a local page tries a local Worker first; the site's is /api/gcsim/…)
    expect(fetch.mock.calls[0][0]).toMatch(/\/gcsim\/gcsim\/abc$/)
    expect(
      await fetchGcsimConfig(gcsimLinkOf('https://db.kqm.gg/db/kqm-1')!)
    ).toEqual({ config: 'xl skill;' })
    expect(
      JSON.parse(
        decodeURIComponent(String(fetch.mock.calls[1][0]).split('q=')[1])
      )
    ).toEqual({ query: { _id: 'kqm-1' }, limit: 1 })
  })

  // juanlab
  it('asks our own Worker, and nobody else, from our site', async () => {
    const fetch = vi.fn(async (_url: string) =>
      Response.json({ config: 'bennett burst;' })
    )
    vi.stubGlobal('fetch', fetch)
    vi.stubGlobal('location', { host: 'juan0177.github.io' })
    await fetchGcsimConfig(gcsimLinkOf('https://gcsim.app/sh/abc')!)
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      `${production}gcsim/abc`,
    ])
    expect(production).toMatch(/^https:\/\/juanlab-/)
  })

  it('says why a link did not load', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"error":"not_found"}', { status: 404 }))
    )
    expect(
      await fetchGcsimConfig(gcsimLinkOf('https://gcsim.app/sh/abc')!)
    ).toEqual({ error: 'not_found' })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('offline')
      })
    )
    expect(
      await fetchGcsimConfig(gcsimLinkOf('https://gcsim.app/sh/abc')!)
    ).toEqual({ error: 'upstream_fail' })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ data: [] })))
    )
    expect(
      await fetchGcsimConfig(gcsimLinkOf('https://db.kqm.gg/db/kqm-x')!)
    ).toEqual({ error: 'not_found' })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('rate limited', { status: 429 }))
    )
    expect(
      await fetchGcsimConfig(gcsimLinkOf('https://db.kqm.gg/db/kqm-x')!)
    ).toEqual({ error: 'busy' })
    const big = 'bennett attack;\n'.repeat(15_000)
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ data: [{ _id: 'kqm-big', config: big }] })
          )
      )
    )
    const clipped = await fetchGcsimConfig(
      gcsimLinkOf('https://db.kqm.gg/db/kqm-big')!
    )
    expect('config' in clipped && clipped.truncated).toBe(true)
    expect('config' in clipped && clipped.config.length).toBeLessThanOrEqual(
      200_000
    )
  })
})
