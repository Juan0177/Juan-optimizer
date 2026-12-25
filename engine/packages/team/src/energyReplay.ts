import type { EnergyGauge } from '@genshin-optimizer/engine/energy'
import {
  energyGauges,
  energyTraceFromRotation,
  SHORT_ENERGY,
  weaponTriggersFromRotation,
} from '@genshin-optimizer/engine/energy'
import {
  energyCalcData,
  STEADY_COUNTED,
  STEADY_REPEATS,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptEnergyCalculator } from '@genshin-optimizer/gi/db'
import { favoniusCritChances, favoniusHolders } from './favoniusCrit'
import type { WrittenOptions, WrittenRotation } from './writtenRotation'
import { simulateWrittenAsync, writtenAttackReader } from './writtenRotation'

/** Replays at most (a few for each Burst short of Energy, the earliest first) */
const MAX_REPLAYS = 48
/** The longest wait for Energy: as long as an action may wait to be ready */
const LONGEST = 30 * 60
/** The most Skills a Burst short of Energy, with none on its way, has its member use again */
const SKILLS_AGAIN = 3
/** A member whose Skill (as tapped) gives Energy: particles, a turret's, or its own */
const skillGivesEnergy = (characterKey: CharacterKey) => {
  const skill = energyCalcData[characterKey]?.skills[0]
  return (
    !!skill &&
    (skill.particles > 0 || skill.perSecond > 0 || skill.flatEnergy > 0)
  )
}

export interface EnergyReplay {
  /** The whole play from the fight's start, its Bursts waiting for their Energy */
  played: WrittenRotation
  gauges: Partial<Record<CharacterKey, EnergyGauge>>
  /** Each member's waits for Energy, frames, by its Burst attempts in the order they come */
  waits: Partial<Record<CharacterKey, number[]>>
  /** Each member's optional Bursts ("Q?") left out short of Energy, by attempt */
  skips: Partial<Record<CharacterKey, number[]>>
  /** Bursts that never had the Energy within 30 s: their member and frame */
  never: { character: CharacterKey; frame: number }[]
  /**
   * Its members' energy weapons that would have given Energy but were on cooldown: whose, which,
   * when (on the gauges' clock) and when it was ready again
   */
  skipped: {
    character: CharacterKey
    weapon: WeaponKey
    frame: number
    ready: number
  }[]
}

/**
 * The written rotation played from the fight's start with each member's Energy followed at its
 * ER (×100%): a Burst short of Energy waits for it, and the rest of the rotation after it, as for
 * a cooldown. The earliest Burst short of it first: played once waiting as long as what is sure to
 * come takes (`energyGauges`; 30 s at most), then again waiting only until its gauge was full in
 * that play (what its kits still did meanwhile counted), and so on until none is short. One with
 * nothing on its way has its member use its Skill again first, once it is ready (as a player gets
 * the Energy), up to `SKILLS_AGAIN` times, when that Skill gives Energy. A steady play from a full
 * gauge holds only the Bursts of its counted rotations, the ones the ER calculator checks. An
 * optional Burst ("Q?") short of Energy, in any rotation, is left out instead, as one not ready.
 * From no Energy the first rotation has no Bursts at all.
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
  const crit = writtenAttackReader(args)
  const holders = favoniusHolders(loadout.weapons)
  let settings = energy.settings
  const waits: EnergyReplay['waits'] = {}
  const skills: Partial<Record<CharacterKey, number[]>> = {}
  const skips: EnergyReplay['skips'] = {}
  const never = new Set<string>()
  /** A member's Burst played `cast`-th: its attempt, the ones left out counted */
  const attemptOf = (character: CharacterKey, cast: number) => {
    const left = skips[character] ?? []
    let attempt = 0
    for (let played = -1; ; attempt++)
      if (!left.includes(attempt) && ++played === cast) return attempt
  }
  const id = (s: { character: CharacterKey; cast: number }) =>
    `${s.character}:${attemptOf(s.character, s.cast)}`
  /** The Burst given a trial wait: its member, attempt, when its wait starts, the Energy it needs */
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
        energySkills: skills,
        energySkips: skips,
        zeroEnergy: energy.empty,
        // (juanlab: the first rotation without its Bursts, not waiting for them)
        ...(energy.empty && { startingEmpty: 'replay' as const }),
      },
      isCancelled
    )
    if (!played?.sim || isCancelled()) return undefined
    const trace = energyTraceFromRotation(
      played.sim,
      keys,
      1,
      constellations,
      false,
      undefined,
      crit
    )
    // (a CRIT context the waits made anew: its chance with the builds played)
    const unknown = trace?.critHits?.filter(
      (hit) =>
        holders.includes(hit.characterKey) &&
        settings.favoniusCrit?.[hit.key] === undefined
    )
    if (trace && unknown?.length)
      settings = {
        ...settings,
        favoniusCrit: {
          ...settings.favoniusCrit,
          ...favoniusCritChances(
            args.database,
            args.teamId,
            args.gender,
            [{ ...trace, critHits: unknown }],
            holders,
            args.calculation
          ),
        },
      }
    const { gauges, shortfalls } = trace
      ? energyGauges(trace, settings, loadout, energy.er, energy.empty)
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
      // (`cast` is the Burst's attempt already: `id` would map it again)
      if (!full && waited >= LONGEST) never.add(`${character}:${cast}`)
    }
    // (a warm-up Burst before the counted rotations plays short: waiting would move the counted
    // ones, at an ER the calculator found enough for them)
    const sim = played.sim.samples?.[0]?.result ?? played.sim
    const heldFrom =
      energy.empty || played.fromStart !== undefined
        ? 0
        : (sim.rotationStarts?.at(
            -(played.countedRotations ?? STEADY_COUNTED)
          ) ?? sim.start) - sim.start
    const next = shortfalls.find(
      (s) => !never.has(id(s)) && (s.frame >= heldFrom || s.optional)
    )
    if (!next || replay >= MAX_REPLAYS) {
      const skipped: EnergyReplay['skipped'] = []
      weaponTriggersFromRotation(
        sim,
        keys,
        1,
        undefined,
        (frame, character, weapon, ready) => {
          if (loadout.weapons[character] === weapon)
            skipped.push({
              character,
              weapon,
              frame: frame - sim.start,
              ready: ready - sim.start,
            })
        }
      )
      return {
        played,
        gauges,
        waits,
        skips,
        never: shortfalls
          .filter((s) => never.has(id(s)))
          .map(({ character, frame }) => ({ character, frame })),
        skipped,
      }
    }
    const attempt = attemptOf(next.character, next.cast)
    if (next.optional) {
      ;(skips[next.character] ??= []).push(attempt)
      continue
    }
    const again = skills[next.character]?.[attempt] ?? 0
    if (
      !Number.isFinite(next.wait) &&
      again < SKILLS_AGAIN &&
      skillGivesEnergy(next.character)
    ) {
      ;(skills[next.character] ??= [])[attempt] = again + 1
      continue
    }
    const list = (waits[next.character] ??= [])
    const waited = list[attempt] ?? 0
    list[attempt] = Math.min(
      LONGEST,
      waited + (Number.isFinite(next.wait) ? next.wait : LONGEST)
    )
    trial = {
      character: next.character,
      cast: attempt,
      from: next.frame - waited,
      need: next.need,
    }
  }
}
