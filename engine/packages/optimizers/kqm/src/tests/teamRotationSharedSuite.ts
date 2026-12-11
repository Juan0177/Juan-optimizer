/**
 * `teamRotationNodes` computed with one team calculation for all buff contexts (`sharedSource`)
 * gives the same formulas as one calculation per context: for rotations of every kind (played by
 * the kits, with set and weapon effects worn and as candidates), each member's problem is built
 * both ways and evaluated at random artifact stats.
 */
import {
  teamRotationEngine,
  teamRotationNodes,
} from '@genshin-optimizer/engine/team'
import { allArtifactSetKeys } from '@genshin-optimizer/gi/consts'
import type { OptNode, ReadNode } from '@genshin-optimizer/gi/wr'
import { forEachNodes, precompute } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { kqmArtData } from '../kqmArtifacts'
import type { PlayedTeam } from './playedTeams'
import { CANDIDATES, random, setup } from './playedTeams'

const SETS: ReadonlySet<string> = new Set(allArtifactSetKeys)

export function sharedSourceSuite(list: PlayedTeam[]) {
  describe('one team calculation for all buff contexts', () => {
    for (const team of list)
      it(`${team.name}: the same formulas as one calculation per context`, () => {
        const { database, teamId, weapons, builds, played } = setup(team)
        const before = teamRotationEngine.fallbacks
        let contexts = 0
        for (const dyn of team.members) {
          const attacks = played(dyn)
          contexts += new Set(
            Object.values(attacks)
              .flat()
              .map((a) => JSON.stringify(a?.states ?? []))
          ).size
          const settings = {
            dyn,
            arts: Object.fromEntries(
              team.members
                .filter((k) => k !== dyn)
                .map((k) => [k, kqmArtData(builds[k])])
            ),
            attacks,
            weapons,
            statFilters: {
              [dyn]: {
                [JSON.stringify(['basic', 'enerRech_'])]: [
                  { value: 120, disabled: false },
                ],
              },
            },
          }
          teamRotationEngine.shared = false
          const each = teamRotationNodes(database, teamId, 'F', settings)!
          teamRotationEngine.shared = true
          const shared = teamRotationNodes(database, teamId, 'F', settings)!
          expect(shared.terms.map((t) => [t.characterKey, t.attack])).toEqual(
            each.terms.map((t) => [t.characterKey, t.attack])
          )
          expect(shared.constraints.map((c) => c.min)).toEqual(
            each.constraints.map((c) => c.min)
          )
          const nodesOf = (r: typeof each) => [
            ...r.terms.map((t) => t.node),
            ...r.constraints.map((c) => c.value),
          ]
          const reads = new Set<string>()
          forEachNodes<OptNode>([...nodesOf(each), ...nodesOf(shared)], (n) => {
            if (n.operation === 'read') reads.add(n.path[1])
          })
          // (no switch is left in a formula)
          expect([...reads].filter((k) => k.startsWith('§'))).toEqual([])
          const bind = (r: ReadNode<number>) => r.path[1]
          const a = precompute(nodesOf(each), {}, bind, 1)
          const b = precompute(nodesOf(shared), {}, bind, 1)
          const next = random(team.members.indexOf(dyn) + 7)
          for (let trial = 0; trial < 24; trial++) {
            const values: Record<string, number> = {}
            for (const key of reads)
              values[key] = SETS.has(key)
                ? // (one candidate at a time at 4 pieces, then mixes)
                  trial < CANDIDATES.length
                  ? key === CANDIDATES[trial]
                    ? 4
                    : 0
                  : [0, 0, 2, 4][Math.floor(next() * 4)]
                : key.endsWith('_')
                  ? next() * 1.5
                  : next() * (key === 'hp' ? 20000 : 1500)
            const x = a([{ values }])
            const y = b([{ values }])
            expect(y.length).toBe(x.length)
            for (let i = 0; i < x.length; i++)
              expect(
                Math.abs(y[i] - x[i]),
                `${dyn} formula ${i} of ${x.length}: ${x[i]} vs ${y[i]}`
              ).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(x[i])))
          }
        }
        // (the shared calculation was used, not its fallback; and there was something to share)
        expect(
          teamRotationEngine.fallbacks,
          String(teamRotationEngine.lastError)
        ).toBe(before)
        expect(contexts).toBeGreaterThan(team.members.length)
      }, 180_000)
  })
}
