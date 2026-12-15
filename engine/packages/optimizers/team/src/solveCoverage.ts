import {
  allArtifactSlotKeys,
  type CharacterKey,
} from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import type { ArtifactsBySlot } from '@genshin-optimizer/gi/solver'
import type { TeamOptSolveInput } from './solveTypes'

type Coverage = {
  objective: TeamOptSolveInput['objective']
  requirements: TeamOptSolveInput['constraints']
  level: number
  pool: WeakSet<ICachedArtifact>
  floor: number
  best?: number
}

/** A completed GPU search can rule out the intersection with a later refinement or exchange. */
export function createSolveCoverage() {
  const last = new Map<CharacterKey, Coverage>()
  return (input: TeamOptSolveInput) => {
    const {
      characterKey,
      arts,
      objective,
      constraints,
      mainStatAssumptionLevel: level,
    } = input
    if (
      input.background ||
      (input.topN ?? 1) !== 1 ||
      Object.values(input.exclusion).some((rule) => rule?.length)
    )
      return undefined
    let floor = Number.NEGATIVE_INFINITY
    const requirements: TeamOptSolveInput['constraints'] = []
    for (const c of constraints) {
      if (c.value === objective) floor = Math.max(floor, c.min)
      else requirements.push({ value: c.value, min: c.min })
    }
    const previous = last.get(characterKey)
    let covered: Set<string> | undefined
    if (
      previous &&
      previous.objective === objective &&
      previous.level === level &&
      Number.isFinite(floor) &&
      floor >= previous.floor &&
      (previous.best === undefined ||
        floor - previous.best > Math.max(1, Math.abs(previous.best)) * 1e-10) &&
      previous.requirements.length === requirements.length &&
      previous.requirements.every(
        (c, i) =>
          c.value === requirements[i].value && c.min === requirements[i].min
      )
    ) {
      // The database replaces edited artifacts even when their IDs stay the same.
      covered = new Set(
        arts.filter((a) => previous.pool.has(a)).map((a) => a.id)
      )
    }
    return {
      covered,
      completed: (prepared: ArtifactsBySlot, best: number | undefined) => {
        const ids = new Set<string>()
        for (const slot of allArtifactSlotKeys)
          for (const a of prepared.values[slot]) {
            if (!a.id || ids.has(a.id)) return
            ids.add(a.id)
          }
        const pool = new WeakSet(arts.filter((a) => ids.has(a.id)))
        last.set(characterKey, {
          objective,
          requirements,
          level,
          floor,
          best,
          pool,
        })
      },
    }
  }
}
