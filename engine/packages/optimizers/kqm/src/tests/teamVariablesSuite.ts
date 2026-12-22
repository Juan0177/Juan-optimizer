/**
 * `teamRotationNodes` with every member's artifacts as variables gives, at any builds, the damage
 * of each attack and the requirements it gives with one member's variables and the others' builds
 * folded in: for rotations of every kind, with set and weapon effects worn and as candidates.
 */
import { teamRotationNodes } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSetKeys } from '@genshin-optimizer/gi/consts'
import type { Data, OptNode } from '@genshin-optimizer/gi/wr'
import { constant, percent, precompute } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import type { PlayedTeam } from './playedTeams'
import { CANDIDATES, random, setup } from './playedTeams'

const SETS: ReadonlySet<string> = new Set(allArtifactSetKeys)
type Stats = Record<string, number>

const dataOf = (stats: Stats): Data => {
  const art: Record<string, ReturnType<typeof constant>> = {}
  const artSet: Record<string, ReturnType<typeof constant>> = {}
  for (const [key, value] of Object.entries(stats))
    if (SETS.has(key)) artSet[key] = constant(value)
    else art[key] = key.endsWith('_') ? percent(value) : constant(value)
  return { art, artSet } as Data
}
const nodesOf = (
  r: NonNullable<ReturnType<typeof teamRotationNodes>>
): OptNode[] => [
  ...r.terms.map((t) => t.node),
  ...r.constraints.map((c) => c.value),
]
const at = (nodes: OptNode[], values: Stats) =>
  precompute(nodes, {}, (r) => r.path[1], 1)([{ values }])

export function teamVariablesSuite(list: PlayedTeam[]) {
  describe("every member's artifacts as variables", () => {
    for (const team of list)
      it(`${team.name}: the same values as one member's`, () => {
        const { database, teamId, weapons, played } = setup(team)
        // (the first member's candidates are in the rotation; everyone may wear any of the sets)
        const settings = {
          attacks: played(team.members[0]),
          weapons,
          statFilters: Object.fromEntries(
            team.members.map((k) => [
              k,
              {
                [JSON.stringify(['basic', 'enerRech_'])]: [
                  { value: 120, disabled: false },
                ],
              },
            ])
          ),
        }
        const whole = nodesOf(
          teamRotationNodes(database, teamId, 'F', {
            ...settings,
            dyn: team.members,
            arts: {},
          })!
        )
        const next = random(11)
        const build = (): Stats => {
          const four = next() < 0.7
          const pick = () => CANDIDATES[Math.floor(next() * CANDIDATES.length)]
          return {
            ...(four ? { [pick()]: 4 } : { [pick()]: 2, [pick()]: 2 }),
            hp: 4780 + next() * 15000,
            atk: 311 + next() * 200,
            hp_: next(),
            atk_: next(),
            def_: next() * 0.4,
            eleMas: next() * 300,
            enerRech_: next(),
            critRate_: next() * 0.8,
            critDMG_: next() * 1.5,
            pyro_dmg_: next() < 0.3 ? 0.466 : 0,
          }
        }
        for (let trial = 0; trial < 3; trial++) {
          const builds = Object.fromEntries(
            team.members.map((k) => [k, build()])
          ) as Record<CharacterKey, Stats>
          const all: Stats = {}
          for (const k of team.members)
            for (const [stat, value] of Object.entries(builds[k]))
              all[`${k}|${stat}`] = value
          const values = at(whole, all)
          for (const dyn of team.members) {
            const one = at(
              nodesOf(
                teamRotationNodes(database, teamId, 'F', {
                  ...settings,
                  dyn,
                  arts: Object.fromEntries(
                    team.members
                      .filter((k) => k !== dyn)
                      .map((k) => [k, dataOf(builds[k])])
                  ),
                })!
              ),
              builds[dyn]
            )
            expect(values.length).toBe(one.length)
            for (let i = 0; i < one.length; i++)
              expect(
                Math.abs(values[i] - one[i]),
                `${dyn} formula ${i} of ${one.length}: ${one[i]} vs ${values[i]}`
              ).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(one[i])))
          }
          expect(values.some((v) => v > 1000)).toBe(true)
        }
      }, 180_000)
  })
}
