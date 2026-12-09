import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import {
  energyFromRotation,
  energyTraceFromRotation,
  openingEnergyFromRotation,
  trackedEnergyFromRotation,
} from '@genshin-optimizer/engine/energy'
import {
  firstRotations,
  openerCounted as openerIsCounted,
  type SimulationResult,
} from '@genshin-optimizer/engine/sim'
import type { WrittenOptions } from './writtenRotation'
import { simulateWritten, writtenAttackReader } from './writtenRotation'

/** Play a zero-energy start, including the transition to the repeating rotation. */
function playOpening(args: WrittenOptions, wholeEncounter: boolean) {
  const onlyOpening =
    firstRotations(args.timing) === 1 &&
    (!args.opener.trim() || openerIsCounted(args.timing))
  const sim = simulateWritten({
    ...args,
    timing: wholeEncounter ? args.timing : { ...args.timing, rotations: 0 },
    startingEmpty: onlyOpening ? 'first' : 'checks',
    repeats: 1,
    keep: 'play',
    samples: 4,
    timelineOnly: true,
    sacrificial: false,
  })?.sim
  return sim
}

/**
 * The calculator's editable prefills and the timed gauge used for the written rotation. `play`:
 * the whole play it tracks the steady pace over, when it was played already
 * (`simulateWrittenWithPlay`).
 */
export function writtenEnergy(
  sim: SimulationResult,
  counted: number,
  args: WrittenOptions,
  repeated: boolean,
  zeroEnergy: boolean,
  play?: SimulationResult
): RotationEnergy {
  const { members, constellations } = args.team
  const crit = writtenAttackReader(args)
  const withCadence = (
    trace: ReturnType<typeof trackedEnergyFromRotation>['trace']
  ) => {
    const every = args.burstEvery
    if (!trace || !every) return trace
    // (an optional Burst on an every-Nth cadence is decided, also where the counted rotations hold
    // none of its skipped copies: the first rotation alone)
    const pending = trace.pendingOptional?.filter(
      (k) => Math.round(every[k] ?? 1) < 2
    )
    return {
      ...trace,
      cadence: every,
      pendingOptional: pending?.length ? pending : undefined,
    }
  }
  // A finite encounter can spend energy in an uncounted opener before the first counted loop. The
  // steady pace is checked on the whole run, Burst to Burst (see `trackEnergyRecharge`).
  let full = sim
  if (repeated || (!zeroEnergy && sim.start > 0)) {
    const played =
      play === undefined
        ? simulateWritten({
            ...args,
            repeats: repeated ? args.repeats : 1,
            keep: 'play',
            samples: 4,
            timelineOnly: true,
            sacrificial: false,
          })
        : undefined
    full = play ?? played?.counted?.sim ?? played?.sim ?? sim
  }
  const tracked =
    full === sim
      ? trackedEnergyFromRotation(
          full,
          members,
          counted,
          constellations,
          repeated,
          undefined,
          crit
        )
      : {
          energy: energyFromRotation(sim, members, counted, constellations),
          trace: energyTraceFromRotation(
            full,
            members,
            counted,
            constellations,
            false,
            repeated ? counted : undefined,
            crit
          ),
        }
  const { energy } = tracked
  let opening: typeof tracked.trace
  if (zeroEnergy) {
    const first = playOpening(args, false)
    if (first)
      energy.opening = openingEnergyFromRotation(first, members, constellations)
    const whole =
      !repeated && firstRotations(args.timing) ? playOpening(args, true) : first
    if (whole)
      opening = withCadence(
        energyTraceFromRotation(
          whole,
          members,
          1,
          constellations,
          false,
          undefined,
          crit
        )
      )
  }
  const rotation =
    zeroEnergy && !repeated ? undefined : withCadence(tracked.trace)
  if (rotation || opening)
    energy.timeline = {
      rotation,
      opening,
    }
  return energy
}
