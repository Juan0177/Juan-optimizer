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
import { ENERGY_SAMPLES } from './writtenPlay'
import type { WrittenOptions } from './writtenRotation'
import { simulateWritten, writtenAttackReader } from './writtenRotation'

/** The energy's own play is read off one sample, its first, as a timeline shows it */
const ENERGY_PLAY = {
  keep: 'play',
  samples: ENERGY_SAMPLES,
  firstSample: true,
  timelineOnly: true,
} as const

/** Play a zero-energy start, including the transition to the repeating rotation. */
function playOpening(args: WrittenOptions, wholeEncounter: boolean) {
  const onlyOpening =
    firstRotations(args.timing) === 1 &&
    (!args.opener.trim() || openerIsCounted(args.timing))
  const sim = simulateWritten({
    ...args,
    timing: wholeEncounter ? args.timing : { ...args.timing, rotations: 0 },
    startingEmpty: onlyOpening ? 'first' : 'checks',
    zeroEnergy: true,
    repeats: 1,
    ...ENERGY_PLAY,
  })?.sim
  return sim
}

/**
 * The calculator's editable prefills and the timed gauge used for the written rotation. Played
 * already (`simulateWrittenWithPlay`): `play`, the whole play its steady pace, or a fight from no
 * Energy, is tracked over, and `begun`, how that fight begins.
 */
export function writtenEnergy(
  sim: SimulationResult,
  counted: number,
  args: WrittenOptions,
  repeated: boolean,
  zeroEnergy: boolean,
  play?: SimulationResult,
  begun?: SimulationResult
): RotationEnergy {
  const { members, constellations } = args.team
  const crit =
    args.critContexts === false ? undefined : writtenAttackReader(args)
  // A finite encounter can spend energy in an uncounted opener before the first counted loop. The
  // steady pace is checked on the whole run, Burst to Burst (see `trackEnergyRecharge`).
  let full = sim
  if (repeated || (!zeroEnergy && sim.start > 0)) {
    const played =
      play === undefined
        ? simulateWritten({
            ...args,
            repeats: repeated ? args.repeats : 1,
            ...ENERGY_PLAY,
          })
        : undefined
    full = play ?? played?.counted?.sim ?? played?.sim ?? sim
  }
  // (a fight from no Energy is tracked from its beginning on, below)
  const isTracked = repeated || !zeroEnergy
  const isWhole = !isTracked && play === sim
  const tracked =
    full === sim && (isTracked || isWhole)
      ? trackedEnergyFromRotation(
          full,
          members,
          counted,
          constellations,
          repeated,
          undefined,
          crit,
          args.burstEvery
        )
      : {
          energy: energyFromRotation(
            sim,
            members,
            counted,
            constellations,
            undefined,
            false,
            args.burstEvery
          ),
          trace: isTracked
            ? energyTraceFromRotation(
                full,
                members,
                counted,
                constellations,
                false,
                repeated ? counted : undefined,
                crit,
                args.burstEvery
              )
            : undefined,
        }
  const { energy } = tracked
  const withCadence = (
    trace: ReturnType<typeof trackedEnergyFromRotation>['trace']
  ) => {
    if (!trace) return trace
    const every = args.burstEvery
    // (an optional Burst on an every-Nth cadence is decided, also where the counted rotations hold
    // none of its skipped copies: the first rotation alone)
    const pending = every
      ? trace.pendingOptional?.filter((k) => Math.round(every[k] ?? 1) < 2)
      : trace.pendingOptional
    // (the copy cadence this play ran with: set even when every member bursts every rotation, so a
    // counted opener without a Burst does not read back as Every 2nd from `burstEvery`)
    const cadence = Object.fromEntries(
      members.map((k) => {
        const played = every?.[k]
        const n =
          played !== undefined
            ? Math.round(played) >= 2
              ? Math.round(played)
              : played === 0
                ? 0
                : 1
            : energy.cadence?.[k] === 0
              ? 0
              : 1
        return [k, n]
      })
    ) as Partial<Record<(typeof members)[number], number>>
    return {
      ...trace,
      cadence,
      pendingOptional: pending?.length ? pending : undefined,
    }
  }
  let opening: typeof tracked.trace
  if (zeroEnergy) {
    const first = begun ?? playOpening(args, false)
    if (first)
      energy.opening = openingEnergyFromRotation(first, members, constellations)
    const whole =
      !repeated && firstRotations(args.timing)
        ? (play ?? playOpening(args, true))
        : first
    if (whole)
      opening = withCadence(
        isWhole
          ? tracked.trace
          : energyTraceFromRotation(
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
  const rotation = isTracked ? withCadence(tracked.trace) : undefined
  if (rotation || opening)
    energy.timeline = {
      rotation,
      opening,
    }
  return energy
}
