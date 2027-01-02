import {
  decodeTeamLink,
  encodeTeamLink,
  readTeamLink,
} from '@genshin-optimizer/gi/team-link'
import { beforeAll, describe, expect, it } from 'vitest'
import { agentTools } from '../catalog'
import type { TeamInput } from '../catalog/inputs'
import type { AgentNames } from '../names'
import { loadNames } from '../names'
import { withStandardBuilds } from '../standardBuilds'
import { askedTeam, teamInputOf, teamJson } from '../team'
import { englishText } from './englishText'

let names: AgentNames
beforeAll(async () => {
  names = await loadNames(englishText)
})

const asked = (input: TeamInput) =>
  askedTeam(input, names, () => {
    throw new Error('nobody is equipped here')
  })

/** Every way a member can be given, on a team of four */
const team: TeamInput = {
  members: [
    {
      character: 'Raiden',
      constellation: 2,
      talents: { burst: 9 },
      weapon: { name: 'The Catch', level: 80, ascension: 5 },
      artifacts: {
        sets: { 'Emblem of Severed Fate': 4 },
        sands: 'enerRech_',
        goblet: 'electro_dmg_',
        circlet: 'critRate_',
        substats: { critRate_: 23.4, critDMG_: 61.38, enerRech_: 18.1 },
        pieces: { goblet: { rarity: 5, level: 16 } },
      },
    },
    {
      character: 'Bennett',
      level: 80,
      weapon: { name: 'Fav Sword', refinement: 3 },
      artifacts: { sets: { 'The Exile': 4, Noblesse: 1 } },
    },
    {
      character: 'Xiangling',
      level: 80,
      ascension: 5,
      weapon: { name: 'Homa', level: 70 },
      artifacts: { sets: { Crimson: 2, Emblem: 2 } },
      stats: { atk: 1900, eleMas: 120, critRate_: 71.2, critDMG_: 150 },
    },
    { character: 'Traveler Hydro' },
  ],
  rotation: 'Raiden E -> Xiangling Q E -> Bennett E Q -> Raiden Q N4C N4C',
  opener: 'Raiden E',
  enemy: { level: 95, resistance: 20 },
}

describe('a team as an agent writes it', () => {
  it('comes back as it was: the same team, whatever is sent again', () => {
    const once = asked(team)
    const again = asked(
      agentTools.simulate_team.input.parse(teamInputOf(once, names))
    )
    const { goblet } = once.members[0]!.build.pieces!
    expect(goblet).toEqual({ rarity: 5, level: 16 })
    // (pieces that are all +20 need not be said)
    expect(teamInputOf(again, names)).toEqual(teamInputOf(once, names))
    expect(teamJson(again, names)).toEqual(teamJson(once, names))
  })

  it('takes a level for an ascended one', () => {
    const { members } = asked(team)
    expect(members.map(({ level, ascension }) => [level, ascension])).toEqual([
      [90, 6],
      [80, 6],
      [80, 5],
      [90, 6],
    ])
    expect(members.map(({ build }) => build.weapon?.ascension)).toEqual([
      5,
      6,
      5,
      undefined,
    ])
  })

  it.each([
    [{ Instructor: 4 }, ['flower', 'plume', 'sands', 'goblet']],
    [{ Instructor: 2, 'Noblesse Oblige': 2 }, ['flower', 'plume']],
    [{ 'Noblesse Oblige': 4 }, []],
  ])('has 4★ pieces where %j has no others', (sets, slots) => {
    const { members } = teamInputOf(
      asked({ members: [{ character: 'Bennett', artifacts: { sets } }] }),
      names
    )
    const pieces = members[0]!.artifacts?.pieces ?? {}
    expect(Object.keys(pieces)).toEqual(slots)
    for (const piece of Object.values(pieces))
      expect(piece).toEqual({ rarity: 4, level: 16 })
  })

  it.each([
    [{ Instructor: 4 }, ['flower', 'plume', 'sands', 'circlet']],
    [{ Instructor: 4 }, ['plume', 'sands', 'goblet', 'circlet']],
    [{ Instructor: 2, 'Noblesse Oblige': 2 }, ['sands', 'goblet']],
  ])('reads its own answer again: %j with 4★ %j', (sets, slots) => {
    const lower = Object.fromEntries(
      slots.map((slot) => [slot, { rarity: 4, level: 16 }])
    )
    const { members } = teamInputOf(
      asked({
        members: [{ character: 'Bennett', artifacts: { sets, pieces: lower } }],
      }),
      names
    )
    expect(members[0]!.artifacts?.pieces).toEqual(lower)
  })

  it('gives what KQM gives when nothing is said', () => {
    const { members } = asked(team)
    expect(members.map(({ constellation }) => constellation)).toEqual([
      2, 6, 6, 6,
    ])
    expect(members[0]!.talent).toEqual({ auto: 10, skill: 10, burst: 9 })
    expect(members[0]!.build.weapon).toMatchObject({ refinement: 5 })
    expect(members[2]!.build.weapon).toMatchObject({ refinement: 1 })
  })

  it('is read whole by the site', () => {
    const { teams, problems } = readTeamLink(
      decodeTeamLink(encodeTeamLink(teamJson(asked(team), names)))
    )
    expect(problems).toEqual([])
    expect(teams[0]!.problems).toEqual([])
    const [raiden, bennett, xiangling] = teams[0]!.team!.members
    expect(raiden!.build).toMatchObject({
      weapon: { key: 'TheCatch', level: 80, ascension: 5, refinement: 5 },
    })
    expect(bennett).toMatchObject({ level: 80, ascension: 6 })
    expect(xiangling).toMatchObject({ level: 80, ascension: 5 })
  })

  it('has the weapons locked that builds were found for, in its link', () => {
    const found = (weapon: string) => ({
      weapon: { key: weapon, refinement: 5 },
      sets: { NoblesseOblige: 4 },
      mains: { sands: 'atk_', goblet: 'atk_', circlet: 'critRate_' },
      rolls: {},
    })
    const builds = {
      Bennett: found('FavoniusSword'),
      Xiangling: found('TheCatch'),
    }
    const members = [
      { character: 'Bennett', weapon: { name: 'Aquila Favonia' } },
      { character: 'Xiangling' },
    ]
    const filled = withStandardBuilds(asked({ members }), { builds } as never)
    expect(teamJson(filled, names).teams[0]!.members).toMatchObject([
      { weapon: { key: 'AquilaFavonia', locked: true } },
      { weapon: { key: 'TheCatch', refinement: 5 } },
    ])
    const [, { weapon }] = teamJson(filled, names).teams[0]!.members
    expect(weapon).not.toHaveProperty('locked')
    // (sent back whole, nobody knows any more which were given)
    const again = asked(teamInputOf(filled, names))
    for (const { weapon } of teamJson(again, names).teams[0]!.members)
      expect(weapon).not.toHaveProperty('locked')
  })

  it('is told what is wrong', () => {
    const members = (...given: TeamInput['members']) =>
      asked({ members: given })
    expect(() =>
      members({ character: 'Raiden' }, { character: 'Raiden Shogun' })
    ).toThrow('Raiden Shogun is in the team twice.')
    expect(() =>
      members({
        character: 'Raiden',
        artifacts: { sets: { Emblem: 4, Noblesse: 2 } },
      })
    ).toThrow('Raiden Shogun has 6 artifact pieces; five fit.')
  })
})

describe('a rotation as an agent writes it', () => {
  const written = (rotation: string, opener?: string) =>
    asked({ ...team, rotation, opener })

  it('is told what of it cannot be played, instead of being played without it', () => {
    expect(() =>
      written(
        'Raiden E -> Furina E Q -> Bennett E Z Q -> Raiden Q N4C',
        'Xiangling (E'
      )
    ).toThrow(
      [
        'Nothing was calculated: the rotation cannot be played as it is written.',
        '- "Furina": no team member with that name',
        '- Bennett: "Z" is not an action',
        '- Xiangling: "(E": no ")" closes it',
        'The team: Raiden Shogun, Bennett, Xiangling, Traveler. get_guide "rotation" has the notation.',
      ].join('\n')
    )
  })

  it('has actions', () => {
    for (const nothing of ['Raiden', '->', '(to be written)'])
      expect(() => written(nothing), nothing).toThrow('has no actions')
  })

  it('takes what is only read otherwise than written', () => {
    expect(() => written('Raiden E W999 -> Bennett E Q')).not.toThrow()
  })

  it('knows everyone as players write them', () => {
    for (const traveler of [
      'Traveler',
      'Hydro Traveler',
      'Traveler Hydro',
      'Traveler (Hydro)',
      'HMC',
      'Aether',
      'Lumine',
    ])
      expect(
        () => written(`${traveler} E Q -> Raiden Q N3C`),
        traveler
      ).not.toThrow()
  })
})
