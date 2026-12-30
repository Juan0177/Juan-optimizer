import { describe, expect, it } from 'vitest'
import type { AgentProgress, TeamInput } from '../catalog'
import { named, testAgent } from './testAgent'

interface Answer {
  dps: number
  members: {
    character: string
    sharePercent: number
    energyRecharge: { has?: number; needs?: number | string }
  }[]
  team: TeamInput
  assumptions: string[]
  warnings: string[]
}
interface Ranked {
  teamDps: number
  percentOfBest: number
  weapon: string
  sets: string
  from?: string
}

const { agent } = testAgent()
const simulate = async (team: object) =>
  (await agent.call('simulate_team', team)).data as unknown as Answer

const NATIONAL = named('Raiden', 'Xingqiu', 'Bennett', 'Xiangling')

describe('an answer to four names', () => {
  it('is whole: builds, rotation, Energy, and what was assumed', async () => {
    const steps: AgentProgress[] = []
    const { data, link } = await agent.call(
      'simulate_team',
      { members: NATIONAL },
      { onProgress: (step) => steps.push(step) }
    )
    const { dps, members, team, assumptions, warnings } =
      data as unknown as Answer
    expect(dps).toBeGreaterThan(60_000)
    // (a known rotation may wait half a second for a Skill: nothing else is wrong with it)
    expect(
      warnings.filter((text) => !/^Each rotation waits 0/.test(text))
    ).toEqual([])
    expect(assumptions.join('\n')).toMatch(
      /rotation[\s\S]*KQM-standard[\s\S]*Raiden Shogun C0[\s\S]*talents 10/i
    )
    expect(members.reduce((sum, m) => sum + m.sharePercent, 0)).toBeCloseTo(
      100,
      0
    )
    for (const { character, energyRecharge } of members)
      expect(energyRecharge.has, character).toBeGreaterThanOrEqual(
        Number(energyRecharge.needs ?? 0) - 0.05
      )
    expect(steps.map(({ progress }) => progress)).toEqual(
      steps.map(({ progress }) => progress).sort((a, b) => a - b)
    )
    expect(link).toMatch(/^https:\/\/stellaroptimizer\.com\//)

    // sent back as it came, it is the same team; with one thing changed, only that differs
    expect((await simulate(team)).dps).toBe(dps)
    const c2 = structuredClone(team)
    c2.members[0]!.constellation = 2
    const changed = await simulate(c2)
    expect(changed.dps).toBeGreaterThan(dps)
    expect(changed.team).toEqual(c2)
  })

  it('keeps what was given, and finds a rotation where none is known', async () => {
    const { team, assumptions, dps } = await simulate({
      members: [
        {
          character: 'Clorinde',
          weapon: { name: 'Black Sword', refinement: 3 },
          artifacts: { sands: 'atk_' },
        },
        ...named('Fischl', 'Kazuha', 'Bennett'),
      ],
    })
    expect(dps).toBeGreaterThan(20_000)
    const [clorinde] = team.members
    expect(clorinde!.weapon).toEqual({ name: 'The Black Sword', refinement: 3 })
    expect(clorinde!.artifacts!.sands).toBe('atk_')
    expect(assumptions[0]).toMatch(/rotation/i)
  })
})

describe('a ranking', () => {
  it('has the best first, and keeps what is given', async () => {
    const { data } = await agent.call('rank_builds', {
      members: [
        { character: 'Raiden', artifacts: { sets: { Emblem: 4 } } },
        ...NATIONAL.slice(1),
      ],
      rankFor: 'Raiden',
      top: 8,
    })
    const { weapons, teamDps } = data as unknown as {
      weapons: Ranked[]
      teamDps: number
    }
    expect(weapons).toHaveLength(8)
    expect(weapons[0]).toMatchObject({ percentOfBest: 100, teamDps })
    const shares = weapons.map(({ percentOfBest }) => percentOfBest)
    expect(shares).toEqual([...shares].sort((a, b) => b - a))
    for (const { sets, from } of weapons) {
      expect(sets).toBe('4 Emblem of Severed Fate')
      expect(from).toBeTruthy()
    }
  })

  it('ranks everything for a member whose build is given in full, as in an answer’s team', async () => {
    const { team } = await simulate({ members: NATIONAL })
    const { data } = await agent.call('rank_builds', {
      ...team,
      rankFor: 'Raiden',
      top: 3,
    })
    const { weapons, artifactSets, assumptions } = data as unknown as {
      weapons: Ranked[]
      artifactSets: Ranked[]
      assumptions: string[]
    }
    expect(weapons).toHaveLength(3)
    expect(artifactSets).toHaveLength(3)
    expect(assumptions.join('\n')).toMatch(/Raiden Shogun's own .* left out/)
  })
})

it('stops when it is told to', async () => {
  const from = performance.now()
  await expect(
    agent.call(
      'rank_builds',
      { members: NATIONAL, rankFor: 'Raiden' },
      { isCancelled: () => performance.now() - from > 500 }
    )
  ).rejects.toThrow()
  expect(performance.now() - from).toBeLessThan(6000)
})
