import { parseRotation } from '@genshin-optimizer/engine/sim'
import { beforeAll, describe, expect, it } from 'vitest'
import type { TeamInput } from '../catalog'
import { knownTeams, teamNames } from '../knownTeams'
import type { AgentNames } from '../names'
import { loadNames } from '../names'
import { askedTeam, keysOf, rotationNames } from '../team'
import { englishText } from './englishText'
import { testAgent } from './testAgent'

let names: AgentNames
beforeAll(async () => {
  names = await loadNames(englishText)
})
const { agent } = testAgent()

interface Known {
  name?: string
  kind: string
  mainDps: string
  members: string[]
  rotation: string
  opener?: string
  source: { name: string; url?: string }
}
const teamsWith = async (character: string, others: string[] = []) => {
  const { data } = await agent.call('find_teams', { character, with: others })
  return (data as { teams: Known[] }).teams
}

describe('known teams', () => {
  it('are found for every main DPS, and can be simulated as they are given', async () => {
    const mains = [...new Set(knownTeams.map((t) => t.characterKey))]
    let count = 0
    for (const main of mains) {
      const known = await teamsWith(names.characterName(main))
      expect(known[0]?.mainDps, main).toBe(names.characterName(main))
      for (const { kind, members, rotation, opener, source } of known) {
        expect(kind).toMatch(/^\p{Lu}/u)
        const input: TeamInput = {
          members: members.map((character) => ({ character })),
          rotation,
          ...(opener && { opener }),
        }
        const team = askedTeam(input, names, () => {
          throw new Error('nobody is equipped here')
        })
        expect(keysOf(team)).toHaveLength(members.length)
        for (const text of [rotation, opener ?? ''])
          expect(
            parseRotation(text, rotationNames(team, names)).warnings,
            text
          ).toEqual([])
        expect(source.name).toBeTruthy()
        count++
      }
    }
    expect(count).toBeGreaterThanOrEqual(knownTeams.length)
  })

  it('go by the names players have for them', async () => {
    const national = await teamsWith('Raiden', ['Xiangling', 'Xingqiu'])
    expect(national[0]).toMatchObject({
      name: 'Raiden National',
      kind: 'National',
    })
    // (a list of names nobody plays under would go unnoticed)
    expect(new Set(knownTeams.flatMap(({ name }) => name ?? []))).toEqual(
      new Set(Object.keys(teamNames))
    )
  })

  it('are narrowed down by who else is in them', async () => {
    const all = await teamsWith('Raiden')
    const some = await teamsWith('Raiden', ['Xiangling'])
    expect(some.length).toBeGreaterThan(0)
    expect(some.length).toBeLessThanOrEqual(all.length)
    for (const { members } of some) expect(members).toContain('Xiangling')
    const { text } = await agent.call('find_teams', {
      character: 'Amber',
      with: ['Aloy'],
    })
    expect(text).toContain('simulate_team still plays any team')
  })
})
