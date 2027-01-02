import { parseRotation } from '@genshin-optimizer/engine/sim'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { allWeaponKeys } from '@genshin-optimizer/gi/consts'
import { beforeAll, describe, expect, it } from 'vitest'
import type { TeamInput } from '../catalog'
import foundTeams from '../foundTeams.json'
import foundTeamsBeta from '../foundTeamsBeta.json'
import { knownRotation, knownTeams, teamNames } from '../knownTeams'
import type { AgentNames } from '../names'
import { loadNames } from '../names'
import others from '../otherRotations.json'
import othersBeta from '../otherRotationsBeta.json'
import type { AskedTeam } from '../team'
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

describe('the rotation of a known team', () => {
  interface Others {
    /** Its own in that fight, where it is another */
    text?: string
    free?: { from: number; text?: string }[]
    weapon?: WeaponKey
    withWeapon?: { from: number; text?: string }[]
  }
  const cases = Object.entries({ ...others, ...othersBeta } as Record<
    string,
    Others & { inFights?: Record<string, Others> }
  >)
  const FIGHTS = ['abyss', 'stygian'].flatMap((mode) =>
    (['pro', 'normal', 'casual'] as const).map((playerSkill) => ({
      name: `${mode}-${playerSkill}`,
      asked: { fight: { mode }, played: { playerSkill } },
    }))
  )
  const team = (
    keys: string[],
    main: string,
    constellation: number,
    weapon?: WeaponKey
  ) =>
    ({
      members: keys.map((key) => ({
        characterKey: key as CharacterKey,
        constellation: key === main ? constellation : 0,
        build: {
          mains: {},
          ...(weapon &&
            key === main && {
              weapon: { key: weapon, refinement: 1, level: 90, ascension: 6 },
            }),
        },
      })),
    }) as unknown as AskedTeam

  const ourTexts = [foundTeams, foundTeamsBeta]
    .flatMap((file) =>
      Object.values(file as Record<string, Record<string, { text?: string }>>)
    )
    .flatMap((teams) => Object.values(teams))
    .map(({ text }) => text)
  /** A guide's, or ours where that does more: the beta's for what a beta changes */
  const ownOf = (keys: string[]) => {
    const known = knownTeams.filter(
      ({ members }) => [...members].sort().join() === [...keys].sort().join()
    )
    return (
      known.filter(({ text }) => ourTexts.includes(text)).at(-1) ?? known[0]!
    )
  }

  it.each(FIGHTS)("suits $name, its main DPS's constellation and weapon", ({
    name,
    asked,
  }) => {
    expect(cases.some(([, { free, withWeapon }]) => free && withWeapon)).toBe(
      true
    )
    for (const [id, { inFights = {}, ...usual }] of cases) {
      const keys = id.split('-')
      const { characterKey: main, text: known } = ownOf(keys)
      const {
        text: own = known,
        free = [],
        weapon,
        withWeapon = [],
      } = inFights[name] ?? usual
      expect(weapon ? allWeaponKeys : [undefined], id).toContain(weapon)
      for (const [steps, on] of [
        [free, undefined] as const,
        ...(weapon ? [[withWeapon, weapon] as const] : []),
      ])
        for (let c = 0; c <= 6; c++) {
          const step = steps.filter(({ from }) => from <= c).at(-1)
          const { text } = knownRotation({
            ...team(keys, main, c, on),
            ...asked,
          })!
          expect(text, `${id} C${c} ${on}`).toBe(step?.text ?? own)
        }
    }
  })

  it('can be played as it is written', () => {
    for (const [id, { inFights = {}, ...usual }] of cases) {
      const input = {
        members: id.split('-').map((key) => ({
          character: names.characterName(key as CharacterKey),
        })),
      }
      const members = rotationNames(
        askedTeam(input, names, () => {
          throw new Error('nobody is equipped here')
        }),
        names
      )
      const texts = [usual, ...Object.values(inFights)].flatMap(
        ({ text, free = [], withWeapon = [] }) => [
          text,
          ...[...free, ...withWeapon].map((step) => step.text),
        ]
      )
      for (const text of new Set(texts))
        expect(parseRotation(text ?? '', members).warnings, text).toEqual([])
    }
  })
})
