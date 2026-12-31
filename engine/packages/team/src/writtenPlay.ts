import {
  firstRotations,
  keptRotations,
  kitModels,
  type RotationAction,
  rotationSamples,
  type SimulationResult,
  simulateRotationSamples,
  WornGear,
} from '@genshin-optimizer/engine/sim'
import type { WrittenOptions, WrittenRotation } from './writtenRotation'
import { prepareWritten } from './writtenRotation'

/** The samples `writtenEnergy` plays the whole rotation with, and the most it takes of a play */
export const ENERGY_SAMPLES = 4
const ENERGY_SAMPLES_SHARED = 8

const hasOptionalBurst = (actions: readonly RotationAction[]): boolean =>
  actions.some(
    (a) =>
      (a.kind === 'burst' && a.optional) ||
      !!a.blocks ||
      (!!a.otherwise && hasOptionalBurst(a.otherwise))
  )

/** A fight's first round and the rotation after it, as a play of only those has them */
function openingOf(sim: SimulationResult): SimulationResult {
  const end = sim.rotationStarts?.[2] ?? sim.frames
  const before = <A extends { start: number }>(all: A[] | undefined) =>
    all?.filter((a) => a.start < end)
  return {
    ...sim,
    frames: end,
    rotationStarts: sim.rotationStarts?.slice(0, 2),
    hits: sim.hits.filter((h) => h.t < end),
    actions: sim.actions.filter((a) => a.start < end),
    waits: before(sim.waits),
    swaps: before(sim.swaps),
    skillUses: sim.skillUses?.filter((u) => u.t < end),
    skippedOptionalBursts: sim.skippedOptionalBursts?.filter((s) => s.t < end),
  }
}

/**
 * The written rotation played (`simulateWritten`) and, where the same simulation gives them, the
 * plays `writtenEnergy` would make of its own (`play`, `opening`); otherwise those are undefined.
 * The energy's play has the likeliest Sacrificial Skill resets: so must this one's first sample,
 * which the ways without a random kit begin with (`resetWays`).
 */
export function simulateWrittenWithPlay(args: WrittenOptions): {
  played?: WrittenRotation
  /** The whole play the energy is tracked over */
  play?: SimulationResult
  /** A fight from no Energy as far as its second rotation */
  opening?: SimulationResult
  /** Whether it could read the builds' stats (`needsRotationCalculation`) */
  tracked?: boolean
} {
  const prepared = prepareWritten(args)
  if (!prepared) return {}
  if (prepared.empty) return { played: prepared.empty }
  const { options, sampleCount, finish, tracked, rotation } = prepared
  const { members, constellations } = args.team
  const gear = args.worn ?? WornGear.of(args.team.gear)
  const mayReset =
    args.sacrificial !== false && members.some((m) => gear.sacrificial(m))
  const energySamples = (most: number) =>
    rotationSamples(members, kitModels, most, constellations)

  // (the rotations played: each copy one when counted so, `countCopies`)
  const rotations = options.countCopies
    ? (options.rotation.copies?.length ?? 1)
    : (options.repeats ?? 1)
  const kept = options.keepLast ?? 2
  const isSteady =
    options.keep === 'last2' &&
    rotations >= kept &&
    rotations >= 2 &&
    sampleCount <= ENERGY_SAMPLES_SHARED &&
    sampleCount >=
      energySamples(Math.min(ENERGY_SAMPLES, args.samples ?? ENERGY_SAMPLES))
  if (isSteady) {
    // (played whole and cut to its counted rotations, it is the steady play exactly)
    const play = simulateRotationSamples(
      { ...options, keep: 'play' },
      sampleCount
    )
    return {
      played: finish(keptRotations(play, rotations - kept)),
      play: sampleCount > 1 && play.resetsCame ? undefined : play,
      tracked,
    }
  }

  const played = finish(simulateRotationSamples(options, sampleCount))
  // (a fight of one rotation: the energy's play has only that one, however it is counted)
  const isFightFromEmpty =
    options.keep === 'all' &&
    options.skipOptionalBursts === 'opener' &&
    !!options.openerCounted &&
    firstRotations(args.timing) !== 1
  if (
    !isFightFromEmpty ||
    mayReset ||
    sampleCount !== energySamples(ENERGY_SAMPLES)
  )
    return { played, tracked }
  // (the energy's opening leaves out every optional Burst, the fight only the first round's)
  const isWithoutOptional =
    options.rotation === rotation &&
    !rotation.steps.some((s) => hasOptionalBurst(s.actions))
  return {
    played,
    play: played.sim,
    opening: isWithoutOptional ? openingOf(played.sim) : undefined,
    tracked,
  }
}
