import type { SimulationResult } from '@genshin-optimizer/engine/sim'
import { energyCalcData } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  TeamEnergyEvent,
  TeamEnergyTrace,
  TeamOptOpeningEnergy,
} from '@genshin-optimizer/gi/db'
import { defaultEnergyCalculator } from './calculatorSettings'
import type { CritContextReader } from './favoniusCrit'
import { critContexts } from './favoniusCrit'
import { SHORT_BURSTS } from './kitEnergy'
import type { EnergyEventCollector } from './rotationEnergy'
import { energyFromRotation, withRotationEnergy } from './rotationEnergy'

/**
 * Save particle arrivals, flat gains and casts on the same clock as the replay. Late particles
 * cross the seam of a repeating span. A finite opening keeps only events that actually arrive.
 * `counted`: a whole steady run whose last `counted` repeats are counted (`countedFrom`). Traced
 * on the first sample; its energy (`sampleEnergy`) comes with it. With `crit`, its Favonius hits
 * keep their CRIT contexts (`critHits`), for the chance with the builds a check is made with.
 */
function traceEnergy(
  simulation: SimulationResult,
  keys: readonly CharacterKey[],
  rotations: number,
  constellations: Partial<Record<CharacterKey, number>>,
  repeat: boolean,
  counted?: number,
  crit?: CritContextReader,
  playedCadence?: Partial<Record<CharacterKey, number>>
) {
  const sim = simulation.samples?.[0]?.result ?? simulation
  if (sim.frames <= 0 || !keys.length || sim.unsupported.length)
    return undefined
  const countedFrom =
    !repeat && counted
      ? (sim.rotationStarts?.at(-counted) ?? sim.start) - sim.start
      : undefined
  const events: TeamEnergyEvent[] = []
  const contexts = crit && critContexts(sim, crit)
  const collector: EnergyEventCollector = {
    add(event) {
      const frame = event.frame - sim.start
      if (
        frame < 0 ||
        (!repeat && countedFrom === undefined && frame >= sim.frames)
      )
        return
      events.push({ ...event, frame: repeat ? frame % sim.frames : frame })
    },
    pendingOptional: [],
    repeat,
    ...(contexts && { critOf: contexts.critOf }),
  }
  const swaps = sim.swaps ?? []
  const first =
    swaps[0]?.from ??
    sim.actions.find((action) => action.start >= sim.start)?.characterKey ??
    keys[0]
  const active = [
    { frame: 0, character: first },
    ...swaps.map((swap) => ({
      frame: Math.max(0, swap.start + swap.frames - sim.start),
      character: swap.to,
    })),
  ].sort((a, b) => a.frame - b.frame)
  const sampleEnergy = energyFromRotation(
    sim,
    keys,
    rotations,
    constellations,
    collector,
    false,
    playedCadence
  )
  const trace: TeamEnergyTrace = {
    members: [...keys],
    frames: sim.frames,
    active,
    events: events.sort((a, b) => a.frame - b.frame),
    ...(collector.pendingOptional.length && {
      pendingOptional: collector.pendingOptional,
    }),
    ...(countedFrom !== undefined && { countedFrom }),
    ...(sim.particleTravel && { particleTravel: sim.particleTravel }),
    repeat,
    ...(contexts?.critHits.length && { critHits: contexts.critHits }),
  }
  return { trace, sampleEnergy, traced: sim }
}

/** A played rotation's energy events on the replay's clock (`traceEnergy`), without its energy */
export const energyTraceFromRotation = (
  ...args: Parameters<typeof traceEnergy>
): TeamEnergyTrace | undefined => traceEnergy(...args)?.trace

/** A played rotation's energy (over all its samples) and its energy events (`traceEnergy`) */
export function trackedEnergyFromRotation(
  ...args: Parameters<typeof traceEnergy>
) {
  const [simulation, keys, rotations, constellations, , , , playedCadence] =
    args
  const traced = traceEnergy(...args)
  return {
    energy:
      traced?.traced === simulation
        ? traced.sampleEnergy
        : energyFromRotation(
            simulation,
            keys,
            rotations,
            constellations,
            undefined,
            false,
            playedCadence
          ),
    trace: traced?.trace,
  }
}

/**
 * Time-limited energy budgets from frame zero and after each Burst expenditure. After a full cast
 * the gauge is empty. After a short cast it can carry at most the full gauge minus that cast's cost.
 */
export function openingEnergyFromRotation(
  sim: SimulationResult,
  keys: readonly CharacterKey[],
  constellations: Partial<Record<CharacterKey, number>>
): TeamOptOpeningEnergy[] {
  const windows: TeamOptOpeningEnergy[] = []
  const bursts = sim.actions.filter((a) => a.frameKey?.startsWith('burst'))
  const prepared = new Map<
    string,
    Omit<TeamOptOpeningEnergy, 'characterKey' | 'cost'>
  >()
  const inputsFor = (from: number, to: number) => {
    const id = `${from}:${to}`
    const cached = prepared.get(id)
    if (cached) return cached
    const seconds = (to - from) / 60
    const energy = energyFromRotation(
      {
        ...sim,
        start: from,
        frames: to - from,
        hits: sim.hits.filter((h) => h.t < to),
      },
      keys,
      1,
      constellations,
      undefined,
      true
    )
    const settings = withRotationEnergy(
      defaultEnergyCalculator(keys, seconds, keys[0], constellations),
      keys,
      energy
    )
    const burstRefundTicks: NonNullable<
      TeamOptOpeningEnergy['burstRefundTicks']
    > = {}
    for (const burst of bursts) {
      if (burst.start >= to) break
      for (const delay of [120, 240, 360]) {
        const tick = burst.start + delay
        if (tick < from || tick >= to) continue
        const key = burst.characterKey
        burstRefundTicks[key] = (burstRefundTicks[key] ?? 0) + 1
      }
    }
    const inputs = {
      castTime: to / 60,
      seconds,
      members: settings.members,
      electroInterval: energy.electroInterval ?? 0,
      nightsoulBursts: energy.nightsoulBursts,
      burstRefundTicks,
    }
    prepared.set(id, inputs)
    return inputs
  }
  for (const characterKey of keys) {
    const data = energyCalcData[characterKey]
    if (!data) continue
    const full = Math.max(0, data.burstCost - data.burstDiscount)
    if (!full) continue
    const short = SHORT_BURSTS[characterKey]
    const shortCost = -(
      data.skills.find((skill) => skill.label === short?.label)?.flatEnergy ?? 0
    )
    let spent = 0
    // (a Burst that gives some of its cost back after it, Jean's, Venti's and Razor's: from 0
    // Energy its first cast takes the whole gauge, each later one the cost less the refund)
    let anchors = [{ at: 0, credit: -data.burstDiscount, spent: 0 }]
    for (const burst of bursts) {
      if (burst.characterKey !== characterKey || burst.optional) continue
      const cost =
        shortCost > 0 && burst.variant?.key === short?.variant
          ? shortCost
          : full
      spent += cost
      for (const anchor of anchors) {
        const need = spent - anchor.spent - anchor.credit
        if (need > 0)
          windows.push({
            characterKey,
            cost: need,
            ...inputsFor(anchor.at, burst.start),
          })
      }
      const anchor = {
        at: burst.start,
        credit: Math.max(0, full - cost),
        spent,
      }
      if (cost >= full) anchors = [anchor]
      else anchors.push(anchor)
    }
  }
  return windows
}
