/** A member's formulas out of the whole team's, against its own problem around its teammates' builds */
import {
  canWield,
  teamOptMembers,
  teamRotationNodes,
} from '@genshin-optimizer/engine/team'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import {
  constant,
  dynRead,
  min,
  prod,
  sum,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { teamOptArtValues } from '../evaluate'
import { createPlayFormulas } from '../playFormulas'
import type { SearchFormulas } from '../searchFormulas'
import { createMemberFormulas, formulasOf } from '../searchFormulas'
import type { TeamFormulas } from '../teamFormulas'
import { createTeamFormulas, teamStats } from '../teamFormulas'
import { formulaTeam, near } from './formulaTeam'

const { build, builds, database, pick, played, settings, teamId, variable } =
  formulaTeam([
    { key: 'Deathmatch', refinement: 3 },
    { key: 'FavoniusLance', refinement: 5 },
    { key: 'ThrillingTalesOfDragonSlayers', refinement: 5 },
  ])
const scale = 0.9

const valuesWith = (
  { bare, columnOf, valuesAt }: SearchFormulas,
  arts: readonly ICachedArtifact[]
) => {
  const stats = bare.slice()
  for (const art of arts)
    for (const [stat, value] of Object.entries(teamOptArtValues(art, 0))) {
      const column = columnOf(stat)
      if (column >= 0) stats[column] += value
    }
  return [...valuesAt(stats)]
}

describe("a member's formulas out of the whole team's", () => {
  const eachWeapon = variable.flatMap((key) =>
    database.weapons.values
      .filter((weapon) => canWield(key, weapon))
      .map((weapon) => ({
        ...Object.fromEntries(
          variable.map((other) => [
            other,
            pick(database.weapons.values.filter((w) => canWield(other, w))),
          ])
        ),
        [key]: weapon,
      }))
  )
  const ofPlays = createPlayFormulas({
    database,
    teamId,
    gender: 'F',
    members: teamOptMembers(database, teamId),
    settings: { mainStatAssumptionLevel: 0 },
    weapons: Object.fromEntries(
      variable.map((key) => [
        key,
        database.weapons.values.filter((weapon) => canWield(key, weapon)),
      ])
    ),
    mainStatAssumptionLevel: 0,
  })

  it.each<{ name: string; teams: () => TeamFormulas[] }>([
    {
      name: 'from one calculation for all weapons',
      teams: () =>
        eachWeapon.map(
          (weapons) =>
            ofPlays({
              attacks: played.forWeapons!(weapons)!.attacks,
              weapons,
              statFilters: settings.statFilters,
              scale,
            })!
        ),
    },
    {
      name: 'from the team calculated once',
      teams: () => [
        createTeamFormulas({
          database,
          teamId,
          attacks: settings.attacks,
          nodes: teamRotationNodes(database, teamId, 'F', {
            ...settings,
            dyn: variable,
            arts: {},
          })!,
          scale,
          mainStatAssumptionLevel: 0,
        }),
      ],
    },
  ])('are those of its own problem, $name', ({ teams }) => {
    const formulasFor = createMemberFormulas()
    let requirements = 0
    let still = 0
    for (const team of teams()) {
      const arts = builds()
      for (const key of variable) {
        const own = formulasOf(team.problem(arts, key))
        const others = teamStats({ ...arts, [key]: [] }, 0)
        const found = formulasFor(team.whole(), key, others)
        expect(found.mins).toEqual(own.mins)
        near(found.fixed, own.fixed)
        requirements += own.mins.length
        if (own.fixed > 0) still++
        for (let i = 0; i < 3; i++) {
          const mine = build()
          const wanted = valuesWith(own, mine)
          const values = valuesWith(found, mine)
          expect(values).toHaveLength(wanted.length)
          values.forEach((value, c) => near(value, wanted[c]))
        }
      }
    }
    expect(requirements).toBeGreaterThan(0)
    expect(still).toBeGreaterThan(0)
  })
})

describe('the damage no piece changes', () => {
  const [atk, em] = [dynRead('atk'), dynRead('eleMas')]
  it.each([
    { name: 'a constant', objective: constant(7), fixed: 7 },
    { name: 'none', objective: prod(3, atk), fixed: 0 },
    { name: 'a constant of a sum', objective: sum(5, prod(3, atk)), fixed: 5 },
    {
      name: 'that of a sum in a product with constants',
      objective: sum(5, prod(3, sum(2, em)), prod(sum(1, atk), sum(4, em))),
      fixed: 11,
    },
    {
      name: 'nothing of a sum under a limit',
      objective: sum(5, prod(3, min(1, sum(0.5, em)))),
      fixed: 5,
    },
  ])('is $name', ({ objective, fixed }) => {
    expect(formulasOf({ objective, constraints: [] }).fixed).toBe(fixed)
  })
})

describe('requirements that are sums', () => {
  const [er, em] = [dynRead('enerRech_'), dynRead('eleMas')]
  const [emblem, noblesse] = [
    dynRead('EmblemOfSeveredFate'),
    dynRead('NoblesseOblige'),
  ]
  const energy = sum(1, er, threshold(emblem, 2, 0.2, 0))
  it.each([
    { name: 'stats and what sets give', values: [energy], areSums: true },
    {
      name: 'each stat times a constant',
      values: [sum(prod(2, er, 3), prod(0.5, em))],
      areSums: true,
    },
    {
      name: 'sets in any way',
      values: [
        sum(
          er,
          prod(threshold(emblem, 2, 1, 0), threshold(noblesse, 2, 1, 0)),
          min(1, sum(emblem, noblesse))
        ),
      ],
      areSums: true,
    },
    { name: 'none asked for', values: [], areSums: true },
    { name: 'a stat under a limit', values: [min(2, er)], areSums: false },
    { name: 'two stats multiplied', values: [prod(er, em)], areSums: false },
    {
      name: 'a stat worth more with a set',
      values: [prod(er, sum(1, threshold(emblem, 4, 0.5, 0)))],
      areSums: false,
    },
    {
      name: 'a threshold on a stat',
      values: [threshold(em, 200, 1, 0)],
      areSums: false,
    },
    { name: 'one that is, one not', values: [er, min(2, em)], areSums: false },
  ])('$name: $areSums', ({ values, areSums }) => {
    const formulas = formulasOf({
      objective: prod(er, em),
      constraints: values.map((value) => ({ value, min: 1 })),
    })
    expect(formulas.areSums).toBe(areSums)
  })
})
