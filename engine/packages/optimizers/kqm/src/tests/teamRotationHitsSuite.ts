/**
 * The result cards' hits (`teamRotationHits`, one buff group's team calculation at a time) add up
 * to the rotation's damage per attack as `evaluateTeamRotation` counts it, for rotations of every
 * kind played by the kits (many groups: states, buffs left out of some hits, members on the field)
 */
import { evaluateTeamRotation } from '@genshin-optimizer/engine/optimizers/team'
import {
  teamRotationHits,
  teamRotationHitsAsync,
  teamRotationNodes,
  teamRotationNodesAsync,
} from '@genshin-optimizer/engine/team'
import { describe, expect, it } from 'vitest'
import type { PlayedTeam } from './playedTeams'
import { setup } from './playedTeams'

export function rotationHitsSuite(list: PlayedTeam[]) {
  describe('the hits of every attack (teamRotationHits)', () => {
    for (const team of list)
      it(`${team.name}: each attack's hits add up to its damage in the rotation`, async () => {
        const { database, teamId, weapons, played } = setup(team)
        const attacks = played(team.members[0])
        const evaluation = evaluateTeamRotation(database, teamId, 'F', {
          arts: {},
          attacks,
          weapons,
        })!
        const hits = teamRotationHits(database, teamId, 'F', {
          attacks,
          weapons,
        })!
        let groups = 0
        for (const member of team.members) {
          const runs = hits[member] ?? []
          expect(runs.length).toBe(attacks[member]?.length ?? 0)
          runs.forEach((attackRuns, i) => {
            groups += attackRuns.length
            const total = attackRuns.reduce(
              (sum, run) => sum + run.hits * (run.hit?.value ?? 0),
              0
            )
            expect(total).toBeCloseTo(evaluation.attacks[member]![i], 4)
          })
        }
        expect(groups).toBeGreaterThan(team.members.length)
        // (the team's formulas in slices: the same ones)
        const settings = { arts: {}, attacks, weapons }
        expect(
          await teamRotationNodesAsync(database, teamId, 'F', settings)
        ).toEqual(teamRotationNodes(database, teamId, 'F', settings))
        const async = await teamRotationHitsAsync([
          database,
          teamId,
          'F',
          { attacks, weapons },
        ])
        expect(
          Object.values(async!).map((runs) =>
            runs.map((r) => r.map((run) => [run.hits, run.hit?.value]))
          )
        ).toEqual(
          Object.values(hits).map((runs) =>
            runs.map((r) => r.map((run) => [run.hits, run.hit?.value]))
          )
        )
      })
  })
}
