import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { kitModels } from './kits'
import { stratifiedRandoms } from './random'
import { simulateRotation } from './simulate'
import type { SimulationResult } from './simulationTypes'
import { likeliest, type PickOutcome } from './skillResets'
import type { KitModel } from './types'
import { WornGear } from './wornGear'

/** The fewest samples of a random kit once a play notices a Sacrificial reset */
const RESET_SAMPLES = 16
/** The most ways a play's Sacrificial resets can fall that are each played, and the fewest */
const RESET_WAYS = 24
const RESET_WAYS_LEAST = 6
/** The chance of the ways left at which they are not worth their plays */
const RESETS_LEFT = 0.02
/** As much of all hits as the ways left could still change, as far as those played tell */
const RESETS_CHANGE = 0.002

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

type RotationSampleOptions = Parameters<typeof simulateRotation>[0]

type RotationSample = NonNullable<SimulationResult['samples']>[number]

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
  options: RotationSampleOptions,
  count: number,
  seed: number
): Generator<undefined, RotationSample[]> {
  if (!Number.isInteger(count) || count < 1 || count > 1024)
    throw new Error('Rotation samples must be an integer between 1 and 1024')
  const { gear = {}, members, sacrificial, sacrificialRandom } = options
  const worn = WornGear.of(gear)
  const resets =
    sacrificial !== false &&
    !sacrificialRandom &&
    !options.pickReset &&
    members.some((m) => worn.sacrificial(m))
  if (count === 1)
    return resets && !options.reactions && !options.random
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
  for (let batch = 0; batch < batches && (!batch || noticed); batch++) {
    const own = seed + batch * 0x1f123bb5
    const slices = stratifiedRandoms(count, own ^ 0x6a932e71)
    for (const [i, random] of stratifiedRandoms(count, own).entries()) {
      if (samples.length) yield
      const slice = Math.floor(slices[i]() * count)
      const pick = drawnBy((slice + (batch + 0.5) / batches) / count)
      const pickReset: PickOutcome = (chances) => {
        noticed = true
        return pick(chances)
      }
      samples.push(simulateRotation({ ...options, random, pickReset }))
    }
  }
  return samples.map((result) => ({ probability: 1 / samples.length, result }))
}

/** Every pick of a play from one draw in [0, 1): draws spread evenly take each way by its chance */
function drawnBy(draw: number): PickOutcome {
  return (chances) => {
    let picked = 0
    while (picked < chances.length - 1 && draw >= chances[picked])
      draw -= chances[picked++]
    draw = Math.min(draw / chances[picked], 1 - Number.EPSILON)
    return picked
  }
}

/** A play's hits a frame, by what they are */
function hitRates({ hits, frames }: SimulationResult) {
  const rates = new Map<string, number>()
  for (const {
    characterKey,
    path,
    element,
    reaction,
    damage,
    weight = 1,
  } of hits) {
    if (damage === false || path[0].startsWith('_')) continue
    const key = `${characterKey}|${path.join('.')}|${element}|${reaction ?? ''}`
    rates.set(key, (rates.get(key) ?? 0) + weight / frames)
  }
  return rates
}

/** The share of a play's hits that another has not */
function hitsApart(a: Map<string, number>, b: Map<string, number>) {
  let apart = 0
  let all = 0
  for (const [key, rate] of a) {
    all += rate
    apart += Math.abs(rate - (b.get(key) ?? 0))
  }
  for (const [key, rate] of b) if (!a.has(key)) apart += rate
  return all ? apart / 2 / all : 0
}

/**
 * The ways a play's Sacrificial resets can fall, as far as the play notices them, each with its
 * chance: the likeliest first, until those left hardly count, for their chance or for how little
 * the ways differ. Those left count as the ways played that went as they did for the longest.
 */
function* resetWays(
  options: RotationSampleOptions
): Generator<undefined, RotationSample[]> {
  const ways: { picks: number[]; result: SimulationResult }[] = []
  /** By the picks before it: each pick's chances, and those a way played took */
  const forks = new Map<
    string,
    { chances: readonly number[]; taken: Set<number> }
  >()
  const open = [{ picks: [] as number[], chance: 1 }]
  let left = 1
  let first: Map<string, number> | undefined
  let apart = 0
  const changes = () => (left * apart) / (1 - left)
  while (
    open.length &&
    left > RESETS_LEFT &&
    ways.length < RESET_WAYS &&
    (ways.length < RESET_WAYS_LEAST || changes() > RESETS_CHANGE)
  ) {
    if (ways.length) yield
    const next = open.reduce((a, b) => (b.chance > a.chance ? b : a))
    open.splice(open.indexOf(next), 1)
    const picks: number[] = []
    let { chance } = next
    const result = simulateRotation({
      ...options,
      pickReset: (chances) => {
        const at = picks.join()
        let fork = forks.get(at)
        if (!fork) forks.set(at, (fork = { chances, taken: new Set() }))
        const asked = next.picks[picks.length]
        const picked = asked ?? likeliest(chances)
        if (asked === undefined) {
          chances.forEach((own, i) => {
            if (i !== picked)
              open.push({ picks: [...picks, i], chance: chance * own })
          })
          chance *= chances[picked]
        }
        fork.taken.add(picked)
        picks.push(picked)
        return picked
      },
    })
    left -= chance
    if (left > RESETS_LEFT) {
      const rates = hitRates(result)
      apart += chance * hitsApart((first ??= rates), rates)
    }
    ways.push({ picks, result })
  }
  return ways.map(({ picks, result }) => ({
    probability: picks.reduce((product, picked, i) => {
      const { chances, taken } = forks.get(picks.slice(0, i).join())!
      const played = [...taken].reduce((sum, own) => sum + chances[own], 0)
      return (product * chances[picked]) / played
    }, 1),
    result,
  }))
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
