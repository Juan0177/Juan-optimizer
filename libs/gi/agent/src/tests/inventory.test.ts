import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { limitsInput } from '../catalog/inputs'
import { AgentError } from '../catalog/types'
import { madeUpGood } from './madeUpGood'
import { testAgent } from './testAgent'

const showcase = JSON.parse(
  readFileSync(
    resolve(
      __dirname,
      '../../../../../engine/packages/model/good/src/enka/fixtures/showcase.json'
    ),
    'utf8'
  )
)

/** Answers every request of the test with this, and keeps what was asked for */
function answering(body: unknown, status = 200) {
  const asked: string[] = []
  vi.stubGlobal('fetch', async (url: URL) => {
    asked.push(String(url))
    return new Response(JSON.stringify(body), { status })
  })
  return asked
}

afterEach(() => vi.unstubAllGlobals())

describe('a UID', () => {
  it('brings the showcase, to play as it is', async () => {
    const { agent } = testAgent()
    const asked = answering(showcase)
    const loaded = await agent.call('load_inventory', { uid: '100000001' })
    expect(asked).toEqual(['https://stellaroptimizer.com/api/enka/100000001'])
    const { characters } = loaded.data as { characters: string[] }
    expect(characters).toHaveLength(4)
    const [character = ''] = characters
    const { data } = await agent.call('list_inventory', { character })
    expect(data).toMatchObject({ character, artifactsWorn: 5 })
    const { data: played } = await agent.call('simulate_team', {
      members: [{ character, equipped: true }],
      rotation: `${character} E Q N3`,
    })
    expect(played).toMatchObject({ assumptions: [] })
    expect((played as { dps: number }).dps).toBeGreaterThan(1000)
  })

  it('says why there is nothing', async () => {
    const { agent } = testAgent()
    const load = (uid: string) => agent.call('load_inventory', { uid })
    await expect(load('12')).rejects.toThrow('A UID has 9 or 10 digits.')
    answering({ error: 'profile_unavailable' }, 403)
    await expect(load('100000001')).rejects.toThrow('Show Character Details')
    answering({ error: 'not_found' }, 404)
    await expect(load('100000001')).rejects.toThrow('No player has this UID.')
    answering('<html>', 502)
    await expect(load('100000001')).rejects.toThrow('Try again in a minute')
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('fetch failed')
    })
    await expect(load('100000001')).rejects.toThrow('no connection')
  })
})

describe('a GOOD file', () => {
  it('is read from its text or its path', async () => {
    const good = JSON.stringify(madeUpGood())
    const { agent } = testAgent({
      readFile: async (path) => {
        if (path === 'mine.json') return good
        throw new Error(`${path} is not there`)
      },
    })
    const byText = await agent.call('load_inventory', { good })
    const byPath = await agent.call('load_inventory', { file: 'mine.json' })
    expect(byPath.data).toEqual(byText.data)
    expect(byText.data).toMatchObject({
      loaded: { characters: 4 },
      hasAllArtifacts: true,
    })
    await expect(
      agent.call('load_inventory', { file: 'other.json' })
    ).rejects.toThrow('other.json is not there')
  })

  it('is refused when it is none', async () => {
    const { agent } = testAgent()
    const load = (input: object) => agent.call('load_inventory', input)
    await expect(load({})).rejects.toThrow('Give one of uid, file or good')
    await expect(load({ good: 'hello' })).rejects.toThrow('not a GOOD file')
    await expect(load({ good: '{"a": 1}' })).rejects.toThrow(
      'not in the GOOD format'
    )
    await expect(load({ file: 'mine.json' })).rejects.toThrow(
      'Files cannot be read here'
    )
  })

  it('is asked for by what needs it', async () => {
    const { agent } = testAgent()
    const members = [{ character: 'Raiden' }]
    for (const [tool, input] of [
      ['list_inventory', {}],
      ['optimize_artifacts', { members }],
      ['simulate_team', { members: [{ character: 'Raiden', equipped: true }] }],
    ] as const)
      await expect(agent.call(tool, input), tool).rejects.toThrow(
        /load_inventory/
      )
  })
})

const refusalOf = (answer: Promise<unknown>) =>
  answer.then(
    () => '',
    (error: AgentError) => error.message
  )

describe('the best of their artifacts', () => {
  const rotation =
    'Raiden E -> Xingqiu E Q N1 -> Bennett Q E -> Xiangling Q E -> Raiden Q N4C N4C'
  const names = ['Raiden', 'Xingqiu', 'Bennett', 'Xiangling']

  it('is found, and what it changes; the inventory stays as it was', async () => {
    const { agent, host } = testAgent()
    await agent.call('load_inventory', { good: JSON.stringify(madeUpGood()) })
    const wornBefore = host.database.chars.values.map(
      (c) => c.equippedArtifacts
    )
    const { data } = await agent.call('optimize_artifacts', {
      members: names.map((character) => ({ character })),
      rotation,
    })
    const found = data as {
      dpsBefore: number
      dpsAfter: number
      dps: number
      changes: { character: string; artifacts: object[] }[]
      members: { energyRecharge: { has?: number; needs?: number } }[]
    }
    expect(found.dpsAfter).toBeGreaterThan(found.dpsBefore)
    expect(found.dps).toBe(found.dpsAfter)
    expect(found.changes.length).toBeGreaterThan(0)
    for (const { energyRecharge } of found.members)
      expect(energyRecharge.has ?? 0).toBeGreaterThanOrEqual(
        (energyRecharge.needs ?? 0) - 0.05
      )
    expect(host.database.chars.values.map((c) => c.equippedArtifacts)).toEqual(
      wornBefore
    )
    // (nothing of a run is left in the player's data)
    expect(host.database.teams.keys).toEqual([])

    // the same gear played on its own is the same number
    const { data: before } = await agent.call('simulate_team', {
      members: names.map((character) => ({ character, equipped: true })),
      rotation,
    })
    expect((before as { dps: number }).dps).toBe(found.dpsBefore)
  })

  it('leaves out the artifacts it is told to', async () => {
    const { agent } = testAgent()
    await agent.call('load_inventory', { good: JSON.stringify(madeUpGood()) })
    const optimize = async (input: object = {}) => {
      const { data } = await agent.call('optimize_artifacts', {
        members: names.map((character) => ({ character })),
        rotation,
        keep: ['Bennett', 'Xingqiu', 'Raiden'],
        ...input,
      })
      const { changes, dps } = data as {
        changes: { artifacts: { id: string }[] }[]
        dps: number
      }
      return {
        dps,
        ids: changes.flatMap(({ artifacts }) => artifacts.map(({ id }) => id)),
      }
    }
    const free = await optimize()
    expect(free.ids.length).toBeGreaterThan(0)
    const without = await optimize({ leaveOutArtifacts: free.ids.slice(0, 2) })
    expect(without.ids).not.toContain(free.ids[0])
    expect(without.ids).not.toContain(free.ids[1])
    expect(without.dps).toBeLessThanOrEqual(free.dps)
    await expect(optimize({ leaveOutArtifacts: ['none'] })).rejects.toThrow(
      'none'
    )
  })

  it('keeps who is to be left alone', async () => {
    const { agent } = testAgent()
    await agent.call('load_inventory', { good: JSON.stringify(madeUpGood()) })
    const { data } = await agent.call('optimize_artifacts', {
      members: names.map((character) => ({ character })),
      rotation,
      keep: ['Raiden', 'Bennett', 'Xingqiu'],
    })
    const { changes } = data as { changes: { character: string }[] }
    expect(changes.map(({ character }) => character)).toEqual(['Xiangling'])
  })

  it('keeps to what each may wear, and ranks what else they could wear', async () => {
    const { agent } = testAgent()
    await agent.call('load_inventory', {
      good: JSON.stringify(madeUpGood(160)),
    })
    const optimize = async (input: object) =>
      (
        await agent.call('optimize_artifacts', {
          members: names.map((character) => ({ character })),
          rotation,
          keep: ['Bennett', 'Xingqiu'],
          ...input,
        })
      ).data as unknown as {
        dps: number
        members: {
          character: string
          build: string
          stats: Record<string, number>
        }[]
        team: {
          members: { artifacts: { sets: object; goblet: string } }[]
        }
        otherOptions?: {
          character: string
          artifactSets: { sets: string; percentOfBest: number }[]
        }[]
      }
    const free = await optimize({ rankOthers: true })
    expect(free.otherOptions!.map(({ character }) => character)).toEqual([
      'Raiden Shogun',
      'Xiangling',
    ])
    for (const { artifactSets } of free.otherOptions!) {
      expect(artifactSets.length).toBeGreaterThan(1)
      const shares = artifactSets.map(({ percentOfBest }) => percentOfBest)
      expect(shares).toEqual([...shares].sort((a, b) => b - a))
      expect(shares[0]).toBeLessThanOrEqual(100)
    }

    const limited = await optimize({
      limits: {
        Raiden: { sets: ['Noblesse Oblige'], goblet: ['atk_'] },
        Xiangling: { sets: ['Emblem', 'Noblesse'] },
      },
    })
    expect(limited.dps).toBeLessThan(free.dps)
    expect(limited.otherOptions).toBeUndefined()
    const [raiden, , , xiangling] = limited.team.members
    expect(raiden!.artifacts.goblet).toBe('atk_')
    expect(raiden!.artifacts.sets).toHaveProperty('Noblesse Oblige')
    expect(
      Object.entries(xiangling!.artifacts.sets).filter(
        ([set, count]) =>
          count > 1 &&
          !['Emblem of Severed Fate', 'Noblesse Oblige'].includes(set)
      )
    ).toEqual([])
  })

  it('says whose artifacts make up none of the sets they may wear', async () => {
    const { agent } = testAgent()
    await agent.call('load_inventory', { good: JSON.stringify(madeUpGood()) })
    const answer = agent.call('optimize_artifacts', {
      members: names.map((character) => ({ character })),
      rotation,
      limits: {
        Raiden: { sets: ['Emblem'] },
        Xiangling: { sets: ['Gladiator'] },
      },
    })
    await expect(answer).rejects.toThrow(AgentError)
    await expect(answer).rejects.toThrow(/allows Xiangling\. /)
  })

  it('have the "minStats" asked for, each of those there are', async () => {
    const { agent } = testAgent()
    await agent.call('load_inventory', { good: JSON.stringify(madeUpGood()) })
    const optimize = (minStats: object) =>
      agent.call('optimize_artifacts', {
        members: names.map((character) => ({ character })),
        rotation,
        keep: ['Bennett', 'Xingqiu'],
        limits: { Xiangling: { minStats } },
      })
    const masteryWith = async (minStats: object) => {
      const { members } = (await optimize(minStats)).data as {
        members: { statsOnCharacterScreen: { eleMas: number } }[]
      }
      return members[3]!.statsOnCharacterScreen.eleMas
    }
    expect(await masteryWith({})).toBeLessThan(600)
    expect(await masteryWith({ eleMas: 600 })).toBeGreaterThanOrEqual(600)

    const stats = limitsInput.shape.minStats.unwrap().keyType.options
    const answer = optimize(
      Object.fromEntries(stats.map((stat) => [stat, 1e6]))
    )
    await expect(answer).rejects.toThrow(AgentError)
    const message = await refusalOf(answer)
    expect(message).toMatch(/^No builds .* reach the "minStats" asked for\. /)
    expect(message.match(/Xiangling needs/g)).toHaveLength(stats.length)
  })

  it('say whose Bursts they cannot charge, and when it is that and "minStats"', async () => {
    const { agent } = testAgent()
    await agent.call('load_inventory', { good: JSON.stringify(madeUpGood()) })
    const refusal = async (limits: object) => {
      const answer = agent.call('optimize_artifacts', {
        members: names.map((character) => ({ character })),
        rotation:
          'Raiden E Q -> Xingqiu E Q -> Bennett Q E -> Xiangling Q E -> Xiangling Q',
        keep: ['Bennett', 'Xingqiu'],
        limits,
      })
      await expect(answer).rejects.toThrow(AgentError)
      return refusalOf(answer)
    }
    const energy = await refusal({})
    expect(energy).toMatch(
      /^No builds from these artifacts charge everyone's Bursts in time\. Raiden Shogun needs [\d.]+% ER and gets [\d.]+% ER\. /
    )
    expect(energy).not.toContain('limits')
    expect(await refusal({ Raiden: { minStats: { critRate_: 100 } } })).toMatch(
      /Bursts in time and reach the "minStats" .* looser "limits"/
    )
  })

  it('says which of its settings do not go together', async () => {
    const { agent } = testAgent()
    await agent.call('load_inventory', { good: JSON.stringify(madeUpGood()) })
    const optimize = (input: object) =>
      agent.call('optimize_artifacts', {
        members: names.map((character) => ({ character })),
        rotation,
        ...input,
      })
    await expect(optimize({ levels: { from: 16, to: 4 } })).rejects.toThrow(
      'none is left'
    )
    await expect(optimize({ notFrom: ['Furina'] })).rejects.toThrow(
      '"notFrom" goes with "useOthersArtifacts"'
    )
    await expect(optimize({ shareWeapons: true })).rejects.toThrow(
      '"shareWeapons" goes with "chooseWeapons"'
    )
    await expect(
      optimize({ limits: { Furina: { sets: ['Emblem'] } } })
    ).rejects.toThrow('Furina, who is not in the team')
  })

  it('finds; it does not take builds', async () => {
    const { agent } = testAgent()
    await agent.call('load_inventory', { good: JSON.stringify(madeUpGood()) })
    await expect(
      agent.call('optimize_artifacts', {
        members: [{ character: 'Raiden', artifacts: { sets: { Emblem: 4 } } }],
      })
    ).rejects.toThrow('use simulate_team')
    await expect(
      agent.call('optimize_artifacts', {
        members: [{ character: 'Raiden', weapon: { name: 'Homa' } }],
        rotation: 'Raiden E Q N4C',
      })
    ).rejects.toThrow('The player has no Staff of Homa')
  })
})
