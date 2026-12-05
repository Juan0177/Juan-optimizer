import type { EnergyGauge } from '@genshin-optimizer/engine/energy'
import {
  energyGauges,
  energyTraceFromRotation,
  SHORT_ENERGY,
} from '@genshin-optimizer/engine/energy'
import { STEADY_REPEATS } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptEnergyCalculator } from '@genshin-optimizer/gi/db'
import type { WrittenOptions, WrittenRotation } from './writtenRotation'
import { simulateWrittenAsync } from './writtenRotation'

/** Replays at most (two for each Burst short of Energy, the earliest first) */
const MAX_REPLAYS = 24
/** The longest wait for Energy: as long as an action may wait to be ready */
const LONGEST = 30 * 60

export interface EnergyReplay {
  /** The whole play from the fight's start, its Bursts waiting for their Energy */
  played: WrittenRotation
  gauges: Partial<Record<CharacterKey, EnergyGauge>>
  /** Each member's waits for Energy, frames, by its Bursts in the order they play */
  waits: Partial<Record<CharacterKey, number[]>>
  /** Bursts that never had the Energy within 30 s: their member and frame */
  never: { character: CharacterKey; frame: number }[]
}

/**
 * The written rotation played from the fight's start with each member's Energy followed at its
 * ER (×100%): a Burst short of Energy waits for it, and the rest of the rotation after it, as for
 * a cooldown. The earliest Burst short of it first: played once waiting as long as what is sure to
 * come takes (`energyGauges`; 30 s at most), then again waiting only until its gauge was full in
 * that play (what its kits still did meanwhile counted), and so on until none is short.
 */
export async function replayWithEnergy(
  args: WrittenOptions,
  energy: {
    settings: TeamOptEnergyCalculator
    er: Partial<Record<CharacterKey, number>>
    /** The fight starts with no Energy (else full) */
    empty: boolean
  },
  isCancelled: () => boolean
): Promise<EnergyReplay | undefined> {
  const { members: keys, gear, constellations } = args.team
  const loadout = {
    weapons: Object.fromEntries(keys.map((k) => [k, gear[k]?.weapon])),
    refinements: Object.fromEntries(keys.map((k) => [k, gear[k]?.refinement])),
    sets: Object.fromEntries(keys.map((k) => [k, gear[k]?.sets])),
  }
  const waits: EnergyReplay['waits'] = {}
  const never = new Set<string>()
  const id = (s: { character: CharacterKey; cast: number }) =>
    `${s.character}:${s.cast}`
  /** The Burst given a trial wait: its member, place, when its wait starts, the Energy it needs */
  let trial:
    | { character: CharacterKey; cast: number; from: number; need: number }
    | undefined
  for (let replay = 0; ; replay++) {
    // (the page gets its turn between replays)
    if (replay) await new Promise((resolve) => setTimeout(resolve, 0))
    if (isCancelled()) return undefined
    const played = await simulateWrittenAsync(
      {
        ...args,
        repeats: args.repeats ?? STEADY_REPEATS,
        keep: 'play',
        samples: 1,
        timelineOnly: true,
        energyWaits: waits,
      },
      isCancelled
    )
    if (!played?.sim || isCancelled()) return undefined
    const trace = energyTraceFromRotation(
      played.sim,
      keys,
      1,
      constellations,
      false
    )
    const { gauges, shortfalls } = trace
      ? energyGauges(trace, energy.settings, loadout, energy.er, energy.empty)
      : { gauges: {}, shortfalls: [] }
    if (trial && replay < MAX_REPLAYS) {
      const { character, cast, from, need } = trial
      trial = undefined
      const list = waits[character]!
      const waited = list[cast] ?? 0
      // (its gauge while it waited, all of it played: the first moment it was enough)
      const full = gauges[character]?.points.find(
        (p) =>
          p.frame >= from &&
          p.frame <= from + waited &&
          p.energy >= need - SHORT_ENERGY
      )
      if (full && full.frame - from < waited) {
        list[cast] = Math.max(1, Math.ceil(full.frame - from))
        continue
      }
      if (!full && waited >= LONGEST) never.add(id({ character, cast }))
    }
    const next = shortfalls.find((s) => !never.has(id(s)))
    if (!next || replay >= MAX_REPLAYS)
      return {
        played,
        gauges,
        waits,
        never: shortfalls
          .filter((s) => never.has(id(s)))
          .map(({ character, frame }) => ({ character, frame })),
      }
    const list = (waits[next.character] ??= [])
    const waited = list[next.cast] ?? 0
    list[next.cast] = Math.min(
      LONGEST,
      waited + (Number.isFinite(next.wait) ? next.wait : LONGEST)
    )
    trial = {
      character: next.character,
      cast: next.cast,
      from: next.frame - waited,
      need: next.need,
    }
  }
}
