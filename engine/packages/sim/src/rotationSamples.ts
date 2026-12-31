import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { kitModels } from './kits'
import { stratifiedRandoms } from './random'
import type { RotationSample, RotationSampleOptions } from './resetWays'
import { resetWays } from './resetWays'
import { playedOnTime, simulateRotation } from './simulate'
import type { SimulationResult } from './simulationTypes'
import type { PickOutcome } from './skillResets'
import type { KitModel } from './types'
import { WornGear } from './wornGear'

/** The fewest samples of a random kit once a play notices a Sacrificial reset */
const RESET_SAMPLES = 16
/**
 * The samples a team's rotation is played with: the most any member's kit needs
 * (`KitModel.sampled`: true is 64, a number its own), at most `requested`. A sample is a whole
 * play of the rotation, so a kit whose randomness is small (Citlali's 30-frame delay) asks for few.
 * One: nothing random but the Sacrificial resets, if any (`resetWays`).
 */
export function rotationSamples(
  members: readonly CharacterKey[],
  kits: Partial<Record<CharacterKey, KitModel>> = kitModels,
  requested = Number.POSITIVE_INFINITY,
  constellations: Partial<Record<CharacterKey, number>> = {}
) {
  const needs = members.map((m) => {
    const own = kits[m]?.sampled
    const sampled =
      typeof own === 'function' ? own(constellations[m] ?? 0) : own
    return sampled === true ? 64 : typeof sampled === 'number' ? sampled : 1
  })
  return Math.max(1, Math.min(requested, Math.max(...needs)))
}

/** Sample whole timelines so random extra hits retain their own aura and buff history. */
export function simulateRotationSamples(
  options: RotationSampleOptions,
  count = rotationSamples(
    options.members,
    options.kits ?? kitModels,
    undefined,
    options.constellations
  ),
  seed = 0x4b514d
): SimulationResult {
  const runs = rotationSampleRuns(options, count, seed)
  let run = runs.next()
  while (!run.done) run = runs.next()
  return summarizeSamples(run.value)
}

/** The editor can paint and take new input between whole samples. */
export async function simulateRotationSamplesAsync(
  options: RotationSampleOptions,
  count: number,
  isCancelled: () => boolean
) {
  let frame = performance.now()
  const runs = rotationSampleRuns(options, count, 0x4b514d)
  let run = runs.next()
  while (!run.done) {
    if (performance.now() - frame >= 10) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      if (isCancelled()) return undefined
      frame = performance.now()
    }
    run = runs.next()
  }
  return summarizeSamples(run.value)
}

/** The samples, one more played at each step */
function* rotationSampleRuns(
  asked: RotationSampleOptions,
  count: number,
  seed: number
): Generator<undefined, RotationSample[]> {
  const options = { ...asked, onTime: asked.onTime ?? playedOnTime(asked) }
  if (!Number.isInteger(count) || count < 1 || count > 1024)
    throw new Error('Rotation samples must be an integer between 1 and 1024')
  const { gear = {}, members, sacrificial, sacrificialRandom } = options
  const worn = WornGear.of(gear)
  const resets =
    sacrificial !== false &&
    !sacrificialRandom &&
    !options.pickReset &&
    members.some((m) => worn.sacrificial(m))
  const { batch: only, firstOnly } = options
  if (count === 1)
    return resets && !firstOnly && !options.reactions && !options.random
      ? yield* resetWays(options)
      : [{ probability: 1, result: simulateRotation(options) }]
  if (options.reactions || options.random || sacrificialRandom)
    throw new Error(
      'Sampled rotations require independent reaction and random state'
    )
  const samples: SimulationResult[] = []
  let noticed = false
  // (a reset noticed in the first `count`: as many again, until its chances come out)
  const batches = resets ? Math.ceil(RESET_SAMPLES / count) : 1
  for (let batch = 0; batch < batches; batch++) {
    if (only === undefined ? batch && !noticed : batch !== only) continue
    const own = seed + batch * 0x1f123bb5
    const slices = stratifiedRandoms(count, own ^ 0x6a932e71)
    for (const [i, random] of stratifiedRandoms(count, own).entries()) {
      if (samples.length) yield
      // (its resets as they most likely fall: `simulateRotation`'s own pick)
      if (firstOnly)
        return [
          { probability: 1, result: simulateRotation({ ...options, random }) },
        ]
      const slice = Math.floor(slices[i]() * count)
      const pick = drawnBy((slice + (batch + 0.5) / batches) / count)
      const pickReset: PickOutcome = (chances) => {
        noticed = true
        return pick(chances)
      }
      samples.push(simulateRotation({ ...options, random, pickReset }))
    }
  }
  if (noticed) samples[0] = { ...samples[0], resetsCame: true }
  return samples.map((result) => ({ probability: 1 / samples.length, result }))
}

/** Every pick of a play from one draw in [0, 1): draws spread evenly take each way by its chance */
function drawnBy(draw: number): (chances: readonly number[]) => number {
  return (chances) => {
    let picked = 0
    while (picked < chances.length - 1 && draw >= chances[picked])
      draw -= chances[picked++]
    draw = Math.min(draw / chances[picked], 1 - Number.EPSILON)
    return picked
  }
}

/** Samples as one result: the first's play, the samples' average time and waits, all their notes */
export function summarizeSamples(samples: RotationSample[]): SimulationResult {
  if (samples.length === 1) return samples[0].result
  const unique = (key: 'notes' | 'warnings') => [
    ...new Set(samples.flatMap(({ result }) => result[key])),
  ]
  // (a whole play's failures index one sample's warnings: `keptRotations` cuts each sample)
  const { failedAt: _, ...first } = samples[0].result
  const unledCharges = samples.flatMap(
    ({ result }) => result.unledCharges ?? []
  )
  return {
    ...first,
    samples,
    ...(unledCharges.length && { unledCharges }),
    frames: samples.reduce(
      (sum, s) => sum + s.probability * s.result.frames,
      0
    ),
    notes: [...unique('notes'), `${samples.length} seeded rotation samples.`],
    warnings: unique('warnings'),
    stalls: samples.reduce<Record<string, number>>((out, s) => {
      for (const [label, frames] of Object.entries(s.result.stalls ?? {}))
        out[label] = (out[label] ?? 0) + s.probability * frames
      return out
    }, {}),
    unsupported: [
      ...new Set(samples.flatMap(({ result }) => result.unsupported)),
    ],
  }
}
