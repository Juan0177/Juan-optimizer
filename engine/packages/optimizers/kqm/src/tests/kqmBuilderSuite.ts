/**
 * KQM's problems from one calculation of the whole team (`createKqmBuilder`) are the ones
 * calculated each by itself (`buildKqmProblem`): the same damage and requirements for any
 * artifacts, for each member of teams of every kind, with other weapons and another rotation too.
 */
import * as team from '@genshin-optimizer/engine/team'
import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'

import type { ICachedWeapon, TeamOpt } from '@genshin-optimizer/gi/db'
import { kqmProblem, scoreOf } from '@genshin-optimizer/gi/solver'
import { describe, expect, it, vi } from 'vitest'
import { kqmArtData } from '../kqmArtifacts'
import {
  buildKqmProblem,
  createKqmBuilder,
  formulasRequired,
  withErRequired,
} from '../kqmBuild'
import { kqmOwnSettings } from '../kqmTeam'
import { kqmWeaponData, kqmWeapons } from '../kqmWeapons'
import type { PlayedTeam } from './playedTeams'
import { CANDIDATES, random, setup } from './playedTeams'

vi.mock('@genshin-optimizer/engine/team', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@genshin-optimizer/engine/team')>()
  return { ...actual, teamRotationNodes: vi.fn(actual.teamRotationNodes) }
})
/** (what a builder falls back to, when the team has a form that its calculation does not know) */
const byItself = vi.mocked(team.teamRotationNodes)

const ER = JSON.stringify(['basic', 'enerRech_'])
const SCALES: Partial<Record<string, number>> = {
  hp: 4000,
  atk: 300,
  def: 200,
  eleMas: 300,
}

/** The same attacks played another way: other hits, some buffs off for them */
const playedOtherwise = (
  attacks: TeamOpt['attacks'],
  roll: () => number
): TeamOpt['attacks'] =>
  Object.fromEntries(
    Object.entries(attacks).map(([k, own]) => [
      k,
      own?.map((attack) => ({
        ...attack,
        hits: attack.hits * (0.5 + roll()),
        ...(attack.states && {
          states: attack.states.filter(() => roll() < 0.7),
        }),
      })),
    ])
  )

export function kqmBuilderSuite(list: PlayedTeam[]) {
  describe('KQM problems from one calculation of the team', () => {
    for (const played of list)
      it(`${played.name}: each as calculated by itself`, () => {
        const { database, teamId, weapons, builds, ...own } = setup(played)
        const { members } = played
        const choices = Object.fromEntries(
          members.map((k): [CharacterKey, ICachedWeapon[]] => [
            k,
            kqmWeapons(k, undefined, { all: true })
              .filter((_, i) => i % 9 === 0)
              .map((w) => kqmWeaponData(w, k)),
          ])
        )
        const settings = kqmOwnSettings(undefined)
        const alone = { teamId, gender: 'F' as const, settings }
        const build = createKqmBuilder(database)
        const together = { ...alone, weapons: choices }
        const roll = random(11)
        for (const dyn of members) {
          // (a second play has most formulas of the first: the builder makes each once)
          const plays = [own.played(dyn)]
          plays.push(playedOtherwise(plays[0], roll))
          for (const [i, weapon] of choices[dyn]!.slice(0, 4).entries()) {
            const problem = {
              dyn,
              arts: Object.fromEntries(
                members
                  .filter((k) => k !== dyn)
                  .map((k) => [k, kqmArtData(builds[k])])
              ),
              attacks: plays[i % 2],
              weapons: { ...weapons, [dyn]: weapon },
              sets: new Set<ArtifactSetKey>(CANDIDATES),
              statFilters: {
                [dyn]: { [ER]: [{ value: 1.4, disabled: false }] },
              },
            }
            byItself.mockClear()
            const built = build(together, problem)!
            expect(byItself).not.toHaveBeenCalled()
            const expected = buildKqmProblem(database, alone, problem)!
            expect(built.mins).toEqual(expected.mins)
            expect(built.paths).toEqual(expected.paths)
            expect(built.members).toEqual(expected.members)
            // (another requirement of the same kind: these formulas, not built again)
            const other = {
              [dyn]: { [ER]: [{ value: 1.7, disabled: false }] },
            }
            expect(formulasRequired(other)).toBe(
              formulasRequired(problem.statFilters)
            )
            const asked = withErRequired(built, other)
            const { graph, ...rest } = build(together, {
              ...problem,
              statFilters: other,
            })!
            expect(asked).toEqual({ ...rest, graph: built.graph })
            expect(graph).toEqual(built.graph)
            const a = kqmProblem(built)
            const b = kqmProblem(expected)
            const stats = [...new Set([...built.scales, ...expected.scales])]
            for (let i = 0; i < 12; i++) {
              const set = CANDIDATES[Math.floor(roll() * CANDIDATES.length)]
              const values = Object.fromEntries(
                stats.map((key) => [
                  key,
                  CANDIDATES.includes(key as ArtifactSetKey)
                    ? key === set
                      ? 4
                      : 0
                    : roll() * (SCALES[key] ?? 0.6),
                ])
              )
              const [got, wanted] = [scoreOf(a, values), scoreOf(b, values)]
              expect(wanted.total).toBeGreaterThan(0)
              expect(Math.abs(got.total / wanted.total - 1)).toBeLessThan(1e-9)
              expect(got.deficit).toBeCloseTo(wanted.deficit, 9)
            }
          }
        }
      })
  })
}
