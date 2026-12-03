/**
 * The result cards' hits (`teamRotationHits`, one buff group's team calculation at a time) add up
 * to the rotation's damage per attack as `evaluateTeamRotation` counts it, for rotations of every
 * kind played by the kits (many groups: states, buffs left out of some hits, members on the field)
 */
import { evaluateTeamRotation } from '@genshin-optimizer/engine/optimizers/team'
import {
  teamRotationHits,
  teamRotationHitsAsync,
} from '@genshin-optimizer/engine/team'
import { describe, expect, it } from 'vitest'
import { setup, teams } from './playedTeams'

describe('the hits of every attack (teamRotationHits)', () => {
  for (const team of teams.slice(0, 6))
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

  it('stops when cancelled', async () => {
    const { database, teamId, weapons, played } = setup(teams[1])
    let asked = 0
    const hits = await teamRotationHitsAsync(
      [
        database,
        teamId,
        'F',
        { attacks: played(teams[1].members[0]), weapons },
      ],
      () => ++asked > 0
    )
    expect(hits).toBeUndefined()
  })
})
