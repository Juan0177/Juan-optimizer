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
