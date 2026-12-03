import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ParsedRotation, RotationAction, RotationStep } from './parse'

/** At most this many written rotations are played as one (members bursting every 2nd and 3rd: 6) */
export const MAX_LOOPS = 6

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)

/**
 * The rotation as played when some members use their Elemental Burst only every Nth rotation
 * (KQM's ER calculator, "Burst: Every 2nd"): `loops` written rotations in a row, each such member's
 * Burst kept in one of every N of them (a step left with nothing to do is left out, no swap to
 * it). `index` is each played action's position in the written rotation (for its timing edits).
 * Undefined when no member that bursts in the rotation bursts less than every rotation.
 */
export function everyNthBursts(
  rotation: ParsedRotation,
  burstEvery: Partial<Record<CharacterKey, number>>
): { rotation: ParsedRotation; loops: number; index: number[] } | undefined {
  const every = (ck: CharacterKey) => {
    const n = Math.round(burstEvery[ck] ?? 1)
    return n >= 2 ? n : 1
  }
  const ns = [
    ...new Set(
      rotation.steps
        .filter((s) => s.actions.some((a) => a.kind === 'burst'))
        .map((s) => every(s.characterKey))
        .filter((n) => n > 1)
    ),
  ]
  if (!ns.length) return undefined
  let loops = ns.reduce((l, n) => (l * n) / gcd(l, n), 1)
  if (loops > MAX_LOOPS) loops = Math.max(...ns)
  const steps: RotationStep[] = []
  const index: number[] = []
  const omittedOptionalBursts: Partial<Record<CharacterKey, number>> = {}
  for (let k = 0; k < loops; k++) {
    let i = 0
    for (const step of rotation.steps) {
      const actions: RotationAction[] = []
      for (const action of step.actions) {
        // (a Burst out of its copy stays as "short only": the simulation knows which one is
        // Varesa's Kablam or Flins' Symphony, and leaves the full ones out)
        actions.push(
          action.kind !== 'burst' || k % every(step.characterKey) === 0
            ? action
            : { ...action, onlyShort: true }
        )
        index.push(i)
        i++
      }
      // (a step left with nothing but such Bursts is left out, its swap too)
      // (an alternative, "Q/N1", is played instead: the step stays)
      if (actions.some((a) => !a.onlyShort || a.otherwise?.length))
        steps.push({ ...step, actions })
      else {
        const omittedOpt = actions.filter(
          (a) => a.kind === 'burst' && a.onlyShort && a.optional
        ).length
        if (omittedOpt)
          omittedOptionalBursts[step.characterKey] =
            (omittedOptionalBursts[step.characterKey] ?? 0) + omittedOpt
        index.splice(index.length - actions.length, actions.length)
      }
    }
  }
  return {
    rotation: {
      ...rotation,
      steps,
      ...(Object.keys(omittedOptionalBursts).length && {
        omittedOptionalBursts,
      }),
    },
    loops,
    index,
  }
}
