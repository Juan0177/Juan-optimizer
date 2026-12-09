import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  ParsedRotation,
  RotationAction,
  RotationCopy,
  RotationStep,
} from './parse'

/** At most this many written rotations are played as one (members bursting every 2nd and 3rd: 6) */
export const MAX_LOOPS = 6

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)

/** Each member's Burst cadence as played: every Nth rotation from 2, else every rotation */
const everyOf =
  (burstEvery: Partial<Record<CharacterKey, number>>) => (ck: CharacterKey) => {
    const n = Math.round(burstEvery[ck] ?? 1)
    return n >= 2 ? n : 1
  }

/**
 * The written rotations a Burst cadence repeats over (`everyNthBursts`' `loops`): the members'
 * every-Nth together (every 2nd and 3rd: 6), the longest one past `MAX_LOOPS`; 1 when every
 * member that bursts in the rotation bursts every rotation
 */
export function burstCycle(
  rotation: Pick<ParsedRotation, 'steps'>,
  burstEvery: Partial<Record<CharacterKey, number>>
) {
  const every = everyOf(burstEvery)
  const ns = [
    ...new Set(
      rotation.steps
        .filter((s) => s.actions.some((a) => a.kind === 'burst'))
        .map((s) => every(s.characterKey))
        .filter((n) => n > 1)
    ),
  ]
  if (!ns.length) return 1
  const cycle = ns.reduce((l, n) => (l * n) / gcd(l, n), 1)
  return cycle > MAX_LOOPS ? Math.max(...ns) : cycle
}

/**
 * The rotation as played when some members use their Elemental Burst only every Nth rotation
 * (KQM's ER calculator, "Burst: Every 2nd"): `loops` written rotations in a row, each such member's
 * Burst kept in one of every N of them (a step left with nothing to do is left out, no swap to
 * it). `index` is each played action's position in the written rotation (for its timing edits).
 * `copies`: exactly that many written rotations instead (the first few counted from the start).
 * Undefined when no member that bursts in the rotation bursts less than every rotation.
 */
export function everyNthBursts(
  rotation: ParsedRotation,
  burstEvery: Partial<Record<CharacterKey, number>>,
  copies?: number,
  /** The first copy's place in the cadence (a first rotation played apart stands for copy 0) */
  fromCopy = 0
): { rotation: ParsedRotation; loops: number; index: number[] } | undefined {
  const every = everyOf(burstEvery)
  const cycle = burstCycle(rotation, burstEvery)
  if (cycle < 2 || (copies !== undefined && copies < 1)) return undefined
  const loops = copies ?? cycle
  const steps: RotationStep[] = []
  const index: number[] = []
  const omittedOptionalBursts: Partial<Record<CharacterKey, number>> = {}
  const copyList: RotationCopy[] = []
  for (let k = 0; k < loops; k++) {
    const copy: RotationCopy = { start: index.length }
    copyList.push(copy)
    let i = 0
    for (const step of rotation.steps) {
      const actions: RotationAction[] = []
      for (const action of step.actions) {
        // (a Burst out of its copy stays as "short only": the simulation knows which one is
        // Varesa's Kablam or Flins' Symphony, and leaves the full ones out)
        actions.push(
          action.kind !== 'burst' ||
            (k + fromCopy) % every(step.characterKey) === 0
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
        if (omittedOpt) {
          omittedOptionalBursts[step.characterKey] =
            (omittedOptionalBursts[step.characterKey] ?? 0) + omittedOpt
          copy.omittedOptionalBursts ??= {}
          copy.omittedOptionalBursts[step.characterKey] =
            (copy.omittedOptionalBursts[step.characterKey] ?? 0) + omittedOpt
        }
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
      copies: copyList,
    },
    loops,
    index,
  }
}
