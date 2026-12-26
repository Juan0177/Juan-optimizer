import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import type { NumNode } from '@genshin-optimizer/gi/wr'
import { input } from '@genshin-optimizer/gi/wr'
import { expect, it } from 'vitest'
import type { TestMember } from '../tests/testTeam'
import { testTeam } from '../tests/testTeam'
import type { MemberBuff } from './memberBuffs'
import { memberBuffs, sameBuffs } from './memberBuffs'

type Team = ReturnType<typeof testTeam>
type Conditional = Record<string, Record<string, string>>

function buffsOf({ database, teamId }: Team, key: CharacterKey) {
  const members = teamOptMembers(database, teamId)
  return memberBuffs(
    database,
    teamId,
    'F',
    members.find((m) => m.characterKey === key)!,
    members.map((m) => m.characterKey)
  )!
}
const statsOf = (buffs: readonly MemberBuff[]) => buffs.map(({ stat }) => stat)
/** A buff as its amount and who gives it, rounded */
const told = (buffs: readonly MemberBuff[], stat: string) => {
  const buff = buffs.find((b) => b.stat === stat)
  return (
    buff && {
      value: +buff.value.toFixed(3),
      givers: buff.givers.map(({ from, value }) => [from, +value.toFixed(3)]),
    }
  )
}
function teamWith(
  members: TestMember[],
  conditionals: Partial<Record<CharacterKey, Conditional>> = {}
) {
  const team = testTeam(members)
  for (const [key, conditional] of Object.entries(conditionals))
    team.database.teamChars.set(team.teamCharIdOf(key as CharacterKey), {
      conditional,
    } as never)
  return team
}

const vaporize: TestMember[] = [
  { key: 'Arlecchino' },
  { key: 'Bennett', weapon: 'AquilaFavonia', set: 'NoblesseOblige' },
  { key: 'Mona' },
  { key: 'Sucrose', set: 'ViridescentVenerer' },
]
const vaporizeOn: Partial<Record<CharacterKey, Conditional>> = {
  Bennett: { Bennett: { activeInArea: 'activeInArea' } },
  Sucrose: { ViridescentVenerer: { swirlpyro: 'pyro', swirlhydro: 'hydro' } },
}

it('tells what each member is given and by whom, a resonance apart from the member that has it', () => {
  const team = teamWith(vaporize, vaporizeOn)
  const { used } = buffsOf(team, 'Arlecchino')
  // (Pyro Resonance's 25% and Noblesse Oblige's 20%)
  expect(told(used, 'atk_')).toEqual({
    value: 0.45,
    givers: [
      ['resonance', 0.25],
      ['Bennett', 0.2],
    ],
  })
  const atk = told(used, 'atk')!
  expect(atk.value).toBeGreaterThan(500)
  expect(atk.givers).toEqual([['Bennett', atk.value]])
  expect(told(used, 'pyro_enemyRes_')).toEqual({
    value: -0.4,
    givers: [['Sucrose', -0.4]],
  })
  // the giver itself: its own set's, and the resonance it has too
  expect(told(buffsOf(team, 'Bennett').used, 'atk_')!.givers).toEqual([
    ['resonance', 0.25],
    ['Bennett', 0.2],
  ])
})

it('keeps apart what none of its hits use', () => {
  const team = teamWith(vaporize, vaporizeOn)
  const arlecchino = buffsOf(team, 'Arlecchino')
  expect(statsOf(arlecchino.used)).not.toContain('hydro_enemyRes_')
  expect(statsOf(arlecchino.unused)).toContain('hydro_enemyRes_')
  const mona = buffsOf(team, 'Mona')
  expect(statsOf(mona.used)).toContain('hydro_enemyRes_')
  expect(statsOf(mona.unused)).toContain('pyro_enemyRes_')
  // (an Anemo character swirls both)
  const sucrose = statsOf(buffsOf(team, 'Sucrose').used)
  expect(sucrose).toContain('hydro_enemyRes_')
  expect(sucrose).toContain('pyro_enemyRes_')
})

it('goes by what a member can do: not by weapons it doesn’t wear, or reactions its team can’t have', () => {
  const team = teamWith(
    [
      { key: 'Xianyun' },
      { key: 'Mona', constellation: 1 },
      { key: 'Bennett' },
      { key: 'KaedeharaKazuha', set: 'ArchaicPetra' },
    ],
    {
      Mona: { Mona: { ProphecyOfSubmersion: 'on' } },
      KaedeharaKazuha: { ArchaicPetra: { element: 'hydro' } },
    }
  )
  const { used, unused } = buffsOf(team, 'Xianyun')
  expect(statsOf(used)).not.toContain('hydro_dmg_')
  expect(statsOf(used)).not.toContain('lunarcharged_dmg_')
  expect(statsOf(unused)).toContain('hydro_dmg_')
  expect(statsOf(unused)).toContain('lunarcharged_dmg_')
})

it('counts CRIT as used on a page that shows hits without it', () => {
  const cryo: TestMember[] = [
    { key: 'KamisatoAyaka' },
    { key: 'Rosaria' },
    { key: 'Mona' },
    { key: 'Kaeya' },
  ]
  const team = teamWith(cryo)
  const { database, teamId, teamCharIdOf } = team
  database.teams.set(teamId, (now) => ({
    conditional: { ...now.conditional, resonance: { ShatteringIce: 'on' } },
  }))
  database.teamChars.set(teamCharIdOf('KamisatoAyaka'), { hitMode: 'hit' })
  const ayaka = buffsOf(team, 'KamisatoAyaka')
  expect(told(ayaka.used, 'critRate_')).toEqual({
    value: 0.15,
    givers: [['resonance', 0.15]],
  })
})

it('counts EM and a reaction’s bonus as used once a hit of the rotation triggers it', () => {
  const team = teamWith([
    { key: 'Arlecchino' },
    { key: 'Mona', constellation: 1 },
    { key: 'Bennett' },
    { key: 'Sucrose' },
  ])
  const { database, teamId, teamCharIdOf } = team
  const rotation = (reaction?: 'vaporize') => {
    database.teams.set(teamId, (now) => ({
      teamOpt: {
        ...(now.teamOpt ?? initTeamOpt()),
        attacks: {
          Arlecchino: [
            {
              path: ['normal', '0'],
              hits: 1,
              hitMode: 'avgHit' as const,
              reaction,
            },
          ],
        },
      },
    }))
    for (const [key, conditional] of [
      ['Mona', { Mona: { ProphecyOfSubmersion: 'on' } }],
      ['Sucrose', { Sucrose: { swirlpyro: 'pyro' } }],
    ] as const)
      database.teamChars.set(teamCharIdOf(key), { conditional } as never)
    return buffsOf(team, 'Arlecchino')
  }
  const without = statsOf(rotation().unused)
  expect(without).toContain('vaporize_dmg_')
  expect(without).toContain('eleMas')
  const vaporizing = statsOf(rotation('vaporize').used)
  expect(vaporizing).toContain('vaporize_dmg_')
  expect(vaporizing).toContain('eleMas')
})

it('counts a reaction the party can’t have once the rotation has it (the enemy’s own element)', () => {
  const team = teamWith([
    { key: 'Xianyun' },
    { key: 'Mona', constellation: 1 },
    { key: 'Bennett' },
  ])
  const { database, teamId, teamCharIdOf } = team
  database.teams.set(teamId, (now) => ({
    teamOpt: {
      ...(now.teamOpt ?? initTeamOpt()),
      attacks: {
        Xianyun: [
          {
            path: ['reaction', 'electrocharged'],
            hits: 1,
            hitMode: 'avgHit' as const,
          },
        ],
      },
    },
  }))
  database.teamChars.set(teamCharIdOf('Mona'), {
    conditional: { Mona: { ProphecyOfSubmersion: 'on' } },
  } as never)
  const { used, unused } = buffsOf(team, 'Xianyun')
  expect(statsOf(used)).toContain('electrocharged_dmg_')
  expect(statsOf(unused)).toContain('lunarcharged_dmg_')
})

it('adds up what several give', () => {
  const team = teamWith(vaporize, vaporizeOn)
  for (const key of ['Arlecchino', 'Bennett', 'Mona', 'Sucrose'] as const) {
    const { used, unused } = buffsOf(team, key)
    const all = [...used, ...unused]
    expect(new Set(statsOf(all)).size).toBe(all.length)
    for (const { value, givers } of all)
      expect(givers.reduce((sum, g) => sum + g.value, 0)).toBeCloseTo(value, 6)
  }
})

it('is what the member’s own page has over the member alone', () => {
  const page = teamWith(vaporize, vaporizeOn).dataFor('Arlecchino')
  const alone = teamWith([{ key: 'Arlecchino' }]).dataFor('Arlecchino')
  const { used } = buffsOf(teamWith(vaporize, vaporizeOn), 'Arlecchino')
  const more = (node: NumNode) =>
    page.Arlecchino!.target.get(node).value -
    alone.Arlecchino!.target.get(node).value
  expect(used.find((b) => b.stat === 'atk_')!.value).toBeCloseTo(
    more(input.total.atk_),
    6
  )
  // (10% RES on its own, −30% with Viridescent Venerer's −40%, of which half counts below 0)
  expect(more(input.enemy.pyro_resMulti_)).toBeCloseTo(1.15 - 0.9, 6)
  expect(told(used, 'pyro_enemyRes_')!.value).toBe(-0.4)
})

it('knows a Traveler, whose source carries its gender', () => {
  const team = teamWith([{ key: 'TravelerDendro' }, { key: 'Nahida' }], {
    TravelerDendro: { TravelerDendro: { a1Stacks: '10' } },
  })
  expect(told(buffsOf(team, 'Nahida').used, 'eleMas')).toEqual({
    value: 60,
    givers: [['TravelerDendro', 60]],
  })
})

it('gives nothing to a member alone', () => {
  const team = teamWith([{ key: 'Arlecchino' }])
  expect(buffsOf(team, 'Arlecchino')).toEqual({ used: [], unused: [] })
})

it('tells buffs of the same amount from the same givers as one', () => {
  const buff = (stat: string, value: number, from: CharacterKey) =>
    ({
      stat,
      value,
      info: { unit: '%' },
      givers: [{ from, value }],
    }) as MemberBuff
  expect(
    sameBuffs([
      buff('pyro_enemyRes_', -0.4, 'Sucrose'),
      buff('atk_', 0.2, 'Bennett'),
      buff('hydro_enemyRes_', -0.4, 'Sucrose'),
      buff('cryo_enemyRes_', -0.4, 'KaedeharaKazuha'),
    ]).map(statsOf)
  ).toEqual([
    ['pyro_enemyRes_', 'hydro_enemyRes_'],
    ['atk_'],
    ['cryo_enemyRes_'],
  ])
})
