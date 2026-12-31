import { describe, expect, it } from 'vitest'
import type { TeamInput } from '../catalog'
import { testAgent } from './testAgent'
import { WHOLE_NATIONAL } from './wholeNational'

interface Compared {
  dps: number
  team: TeamInput
  teams: {
    members: string[]
    isTheTeamGiven?: boolean
    dps: number
    gainPercent: number
    rotation: string
  }[]
}

const { agent } = testAgent()
const { rotation } = WHOLE_NATIONAL
const members = WHOLE_NATIONAL.members.map(({ character }) => ({ character }))
const compare = async (input: object) =>
  (await agent.call('compare_teammates', { members, rotation, ...input }))
    .data as unknown as Compared

describe('who could take a place in a team', () => {
  it('is every candidate in each place, the best one first', async () => {
    const { teams, dps, team } = await compare({
      candidates: ['Yelan'],
      keep: ['Raiden', 'Bennett', 'Xiangling'],
      constellations: { Raiden: [2] },
    })
    expect(teams).toHaveLength(3)
    const given = teams.find(({ isTheTeamGiven }) => isTheTeamGiven)!
    const yelan = teams.find(({ members: who }) =>
      who.some((name) => name.startsWith('Yelan C'))
    )!
    expect(given.gainPercent).toBe(0)
    for (const { members: who, isTheTeamGiven } of teams)
      expect(who[0]).toBe(`Raiden Shogun C${isTheTeamGiven ? 0 : 2}`)
    expect(yelan.members.join()).not.toContain('Xingqiu')
    expect(yelan.rotation).toContain('Yelan E Q')
    expect(teams[0]!.dps).toBeGreaterThanOrEqual(teams[1]!.dps)
    // (the best is a team like any answer's, with its rotation)
    expect(team.rotation).toBe(teams[0]!.rotation)
    expect(Math.abs(dps / teams[0]!.dps - 1)).toBeLessThan(0.01)
  }, 120_000)

  it('is compared with a signature weapon', async () => {
    const { teams } = await compare({
      constellations: { Raiden: [0] },
      signatures: { Raiden: [0, 1] },
    })
    // (the team given has another weapon: C0 without the signature is that team)
    expect(teams.map(({ members: [raiden] }) => raiden).sort()).toEqual([
      'Raiden Shogun C0',
      'Raiden Shogun C0 (Engulfing Lightning R1)',
    ])
  }, 120_000)

  it('says when there is nothing to compare', async () => {
    await expect(compare({})).rejects.toThrow('nothing to compare')
    await expect(
      compare({ constellations: { Furina: [0, 1] } })
    ).rejects.toThrow('Furina is neither in the team nor')
    await expect(compare({ signatures: { Xiangling: [1] } })).rejects.toThrow(
      'Xiangling has no signature weapon'
    )
  }, 60_000)
})
