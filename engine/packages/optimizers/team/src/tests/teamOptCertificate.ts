import { notEmpty } from '@genshin-optimizer/common/util'
import { teamOptWeaponCandidates } from '@genshin-optimizer/engine/team'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import { preprocess, solveLocal } from '@genshin-optimizer/gi/solver'
import { compactArtifacts } from '@genshin-optimizer/gi/solver-tc'
import { expect } from 'vitest'
import { meetsSetRules } from '../setRules'
import { type OptimizeTeamRequest, optimizeTeam } from '../solve'
import type { TeamOptSolver } from '../solveTypes'
import { createTeamSetup } from '../teamSetup'
import { beatOf, buildsOf, bySlot, copyState, teamOptPool } from '../teamState'
import { createTeamSteps } from '../teamSteps'

export const localSolve: TeamOptSolver = async ({
  arts,
  objective,
  constraints,
  exclusion,
  mainStatAssumptionLevel,
  topN = 1,
}) => {
  const [best, ...more] = solveLocal(
    preprocess({
      arts: compactArtifacts(arts, mainStatAssumptionLevel, false),
      optimizationTarget: objective,
      constraints,
      exclusion,
      topN,
    }),
    exclusion
  ).builds
  return best && { value: best.value, artifactIds: best.artifactIds, more }
}

export async function optimizeAndCheck(request: OptimizeTeamRequest) {
  const result = await optimizeTeam(request)
  if (!result?.rounds) return result
  const { database, teamOpt, maxRounds = 4 } = request
  const setup = createTeamSetup({ ...request, maxRounds })!
  const { worsened } = createTeamSteps(setup, {
    ...request,
    maxRounds,
    isCancelled: () => false,
    onStep: undefined,
  })
  const state = copyState({ builds: result.builds, weaponIds: result.weapons })
  setup.useContext(state)
  const base = setup.settledIn(state)!
  for (const member of setup.order) {
    const key = member.characterKey
    const config = setup.optConfigs[key]!
    const others = setup.members.filter((m) => m !== member)
    const taken = new Set(
      others
        .flatMap((m) => Object.values(state.builds[m.characterKey] ?? {}))
        .filter(notEmpty)
    )
    const arts = teamOptPool(
      setup.allArts,
      member,
      config,
      teamOpt,
      setup.teamLocations,
      taken
    )
    const own = state.weaponIds[key] ?? member.weaponId
    const weapons = teamOpt.optimizeWeapons
      ? teamOptWeaponCandidates(
          database,
          member,
          own,
          teamOpt,
          setup.teamLocations,
          new Set(others.flatMap((m) => state.weaponIds[m.characterKey] ?? [])),
          state.weaponIds
        )
      : []
    const exclusion = config.artSetExclusion
    for (const id of new Set([own, ...weapons.map((w) => w.id)])) {
      if (
        id !== own &&
        request.weaponFilter?.[key] &&
        !request.weaponFilter[key].has(id)
      )
        continue
      const check = (ids: string[]) => {
        const next = copyState(state)
        next.builds[key] = bySlot(database, ids)
        next.weaponIds[key] = id
        if (!meetsSetRules(setup.artsIn(next, key), exclusion)) return
        const score = setup.settledIn(next)
        if (!score || score.unmet[key]?.length || worsened(base, score)) return
        expect(
          score.total,
          `${key} with ${id} and ${ids.join(', ')}`
        ).toBeLessThanOrEqual(beatOf(base.total))
      }
      const { objective, constraints } = setup.problemIn(
        state,
        key,
        database.weapons.get(id)
      )!
      const best = await localSolve({
        characterKey: key,
        arts,
        objective,
        constraints,
        exclusion,
        mainStatAssumptionLevel: setup.mainStatAssumptionLevel,
      })
      if (best) check(best.artifactIds)
      // A rotation can change only on the candidate's own replay.
      if (buildsOf(arts) <= 256) {
        const slots = allArtifactSlotKeys.map((slot) =>
          arts.filter((art) => art.slotKey === slot)
        )
        const visit = (picked: ICachedArtifact[]) => {
          if (picked.length === slots.length)
            return check(picked.map((a) => a.id))
          for (const art of slots[picked.length]) visit([...picked, art])
        }
        visit([])
      }
    }
  }
  return result
}
