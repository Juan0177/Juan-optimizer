import { afterEach, describe, expect, it, vi } from 'vitest'
import { testAgent } from './testAgent'
import { WHOLE_NATIONAL } from './wholeNational'

interface Answer {
  dps: number
  team: {
    members: {
      character: string
      constellation: number
      weapon: { name: string; refinement: number }
      artifacts: Record<string, unknown>
    }[]
    rotation: string
    enemy?: object
    fight?: object
  }
  readDifferently: string[]
}

const { agent } = testAgent()
const played = async (tool: 'simulate_team' | 'import_gcsim', input: object) =>
  (await agent.call(tool, input)).data as unknown as Answer
const exported = async (input: object = {}) =>
  (await agent.call('export_gcsim', { ...WHOLE_NATIONAL, ...input }))
    .data as unknown as { config: string; notes: string[] }

afterEach(() => vi.unstubAllGlobals())

describe('a gcsim config', () => {
  it('written from a team is that team when it is read', async () => {
    const { config } = await exported()
    expect(config).toContain('raidenshogun char lvl=90/90 cons=2')
    expect(config).toContain('while 1 {')
    const before = await played('simulate_team', WHOLE_NATIONAL)
    const { team, dps } = await played('import_gcsim', { config })
    expect(team.members).toEqual(before.team.members)
    expect(Math.abs(dps / before.dps - 1)).toBeLessThan(0.002)
    expect(team).not.toHaveProperty('enemy')
    expect(team).not.toHaveProperty('fight')
  })

  it('has the enemy and how the fight starts', async () => {
    const { config } = await exported({
      enemy: { level: 95, resistances: { pyro: 40 }, hp: 4_000_000 },
      fight: {
        startingEnergy: 'empty',
        startingHp: { Xiangling: 50 },
        ping: 200,
      },
    })
    const { team } = await played('import_gcsim', { config })
    expect(team.enemy).toMatchObject({ level: 95, resistances: { pyro: 40 } })
    expect(team.fight).toMatchObject({
      startingEnergy: 'empty',
      startingHp: { Xiangling: 50 },
      ping: 200,
    })
  })

  it('needs artifacts', async () => {
    await expect(
      exported({
        members: [{ character: 'Raiden', stats: { atk: 2000 } }],
        rotation: 'Raiden E Q N4C',
      })
    ).rejects.toThrow('Raiden Shogun "artifacts" in place of "stats"')
  })

  it('comes from a link too, and says why it does not', async () => {
    const { config } = await exported()
    const asked: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(String(url))
      return new Response(JSON.stringify({ config }))
    })
    const { dps } = await played('import_gcsim', {
      link: 'https://gcsim.app/sh/abc-123',
    })
    expect(dps).toBeGreaterThan(1000)
    // (juanlab: shared links go through our own Worker, not Stellar's server)
    expect(asked).toEqual([
      'https://juanlab-gcsim.gianni-nacu-4055.workers.dev/gcsim/gcsim/abc-123',
    ])
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(JSON.stringify({ error: 'not_found' }), { status: 404 })
    )
    await expect(
      played('import_gcsim', { link: 'https://gcsim.app/sh/abc-124' })
    ).rejects.toThrow('There is no sim at this link.')
    await expect(
      played('import_gcsim', { link: 'https://example.com/sh/abc' })
    ).rejects.toThrow('The link is not to a sim')
    await expect(played('import_gcsim', {})).rejects.toThrow(
      'Give the "config" text or a "link"'
    )
    await expect(
      played('import_gcsim', { config: 'raiden E Q' })
    ).rejects.toThrow('No team is in this config')
  })
})
