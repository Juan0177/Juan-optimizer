/**
 * A shared reaction counts for each contributor as much as its stats add, whoever triggers it: in a
 * team's evaluation, in a run's result and in a member's own target.
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { teamOptResultGear } from '../display'
import {
  damageParts,
  evaluateNodes,
  evaluateTeamRotation,
  sharesReactions,
  triggeredDamage,
} from '../evaluate'
import { memberRotationTarget } from '../memberTarget'
import { teamOptResultWithShares } from '../savedShares'
import { optimizeTeam } from '../solve'
import type { TeamOptEvaluation } from '../solveTypes'
import { formulaTeam, members, near } from './formulaTeam'
import { localSolve } from './teamOptCertificate'

const sum = (values: Iterable<number | undefined>) =>
  [...values].reduce<number>((all, value) => all + (value ?? 0), 0)

describe('a shared reaction', () => {
  const { database, teamId, settings, variable, builds } = formulaTeam()
  const { attacks } = settings
  const isShared = (key: CharacterKey, i: number) =>
    !!attacks[key]?.[i].reactionContributors?.length

  it('counts for its contributors, by their stats', () => {
    expect(sharesReactions(attacks)).toBe(true)
    for (let n = 0; n < 5; n++) {
      const arts = builds()
      const evaluation = evaluateTeamRotation(database, teamId, 'F', {
        ...settings,
        arts,
      })!
      near(sum(Object.values(evaluation.members)), evaluation.total)
      near(
        sum(members.map((key) => triggeredDamage(evaluation, key))),
        evaluation.total
      )
      const own = Object.fromEntries(
        members.map((key) => [
          key,
          sum(
            (evaluation.attacks[key] ?? []).filter((_, i) => !isShared(key, i))
          ),
        ])
      )
      for (const key of members)
        for (const [i, by] of Object.entries(evaluation.shared?.[key] ?? {})) {
          expect(isShared(key, +i)).toBe(true)
          near(sum(Object.values(by)), evaluation.attacks[key]![+i])
          for (const [from, part] of Object.entries(by)) {
            expect(attacks[key]![+i].reactionContributors).toContain(from)
            own[from] += part!
          }
        }
      for (const key of members) near(evaluation.members[key]!, own[key])
      expect(
        members.some(
          (key) =>
            Math.abs(
              evaluation.members[key]! - triggeredDamage(evaluation, key)
            ) > 1
        )
      ).toBe(true)
    }
  })

  it("is in a member's own target as much as its stats add", () => {
    for (const key of variable) {
      const arts = builds()
      const rotation = { ...settings, arts: { ...arts, [key]: [] } }
      const target = memberRotationTarget(
        database,
        teamId,
        'F',
        key,
        { ...initTeamOpt(), attacks },
        undefined,
        rotation
      )!
      for (let n = 0; n < 4; n++) {
        const pieces = builds()[key]!
        const evaluation = evaluateTeamRotation(database, teamId, 'F', {
          ...rotation,
          arts: { ...arts, [key]: pieces },
        })!
        const [team, member] = evaluateNodes(
          [target.team, target.member],
          pieces,
          0
        )
        near(team, evaluation.total)
        near(member, evaluation.members[key]!)
      }
    }
  })

  it('is in the result of a run, and in one saved before it was', async () => {
    const teamOpt = { ...initTeamOpt(), attacks }
    const result = (await optimizeTeam({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      solve: localSolve,
      maxRounds: 1,
      skipRankings: true,
    }))!
    const direct = evaluateTeamRotation(database, teamId, 'F', {
      attacks,
      ...teamOptResultGear(database, teamId, result),
    })!
    near(result.after.total, direct.total)
    for (const key of members)
      near(result.after.members[key]!, direct.members[key]!)
    const byTrigger = ({ shared: _, ...evaluation }: TeamOptEvaluation) => ({
      ...evaluation,
      members: Object.fromEntries(
        members.map((key) => [key, triggeredDamage(evaluation, key)])
      ),
    })
    const restored = teamOptResultWithShares(database, teamId, teamOpt, {
      ...result,
      before: byTrigger(result.before),
      after: byTrigger(result.after),
    })
    for (const key of members) {
      near(restored.after.members[key]!, direct.members[key]!)
      near(restored.before.members[key]!, result.before.members[key]!)
      near(
        sum(damageParts(direct, key).map(({ damage }) => damage)),
        direct.members[key]!
      )
    }
    expect(teamOptResultWithShares(database, teamId, teamOpt, result)).toBe(
      result
    )
    const saved = { ...result, after: byTrigger(result.after) }
    database.arts.remove(Object.values(result.builds.Flins!).find((id) => id)!)
    expect(
      teamOptResultWithShares(database, teamId, teamOpt, saved).after
    ).toEqual(saved.after)
  })
})
