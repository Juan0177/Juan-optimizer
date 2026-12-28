import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import { fieldFrames } from '@genshin-optimizer/engine/energy'
import type {
  AttackPart,
  GearAnswers,
  RotationWait,
  SimGear,
  SimulationResult,
} from '@genshin-optimizer/engine/sim'
import {
  isSacrificialWeapon,
  joinedAttacks,
  kitModels,
  rotationSamples,
  rotationWaits,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import type { TeamDataOverrides } from './data'
import type { ArtifactAmounts, ReadsCalculation } from './rotationCalculation'
import { joinedPaces, type PlayedPace } from './rotationPace'

/** The written rotation played for KQM builds: each member's attacks per rotation */
export interface KqmPlayed {
  attacks: TeamOpt['attacks']
  /** Seconds per rotation, rounded to 0.1 s for display and saved settings (absent: the team's rotation time) */
  rotationTime?: number
  /** Exact seconds per rotation (unrounded, for rotation search DPS without 0.1 s step noise) */
  exactTime?: number
  /** Counted from the fight's start: how long the first rotation and the ones after it take */
  pace?: PlayedPace
  energy?: RotationEnergy
  /** The same rotation's pace with Sacrificial resets disabled, when applicable. */
  energyRotationTime?: number
  /** What each rotation waits for to be ready, seconds */
  stalls?: RotationWait[]
  /** As many plays as this, each as likely, it is the average of (random hits, resets) */
  samples?: number
  /**
   * What it asked of the gear worn (`playsAs`): with gear that answers the same and the same
   * candidates, conditionals and constellations, this is the play too (unless it `readsStats`)
   */
  gearAnswers?: GearAnswers
  /** It read the team's stats too: another build's play may go another way whatever it wears */
  readsStats?: boolean
  /**
   * What it read of the builds' artifacts (`readsStats`): with the same weapons and these amounts,
   * this is the play too. Absent: it depends on more
   */
  statsRead?: ArtifactAmounts
  /**
   * Seconds each member is on the field a rotation, as played with the builds' weapons (the ER
   * calculator's field time is from the play without Sacrificial resets, `energyRotationTime`)
   */
  fieldTime?: Partial<Record<CharacterKey, number>>
  /** Half of a play's samples: what it takes to join them with the others */
  half?: {
    buffs: AttackPart['buffs']
    rotations: number
    sim: KqmPlayTimes & Pick<SimulationResult, 'resetsCame'>
  }
}
type KqmPlayTimes = Pick<
  SimulationResult,
  'start' | 'frames' | 'swaps' | 'actions' | 'stalls' | 'stallSpans'
>

/**
 * A play in parts that workers play side by side, each of whole samples: its damage (a random
 * kit's half of the samples), the other half's (`again`), and the ER calculator's rotation
 */
export type KqmPlayPart = 'damage' | 'again' | 'energy'

/**
 * What a KQM replay plays the rotation with: the KQM constellations, the builds' weapons and sets
 * (none before any build is found), and the builds' calculation data (for stats and heals the
 * simulation reads)
 */
export interface KqmReplayInput {
  constellations: Partial<Record<CharacterKey, number>>
  gear: Partial<Record<CharacterKey, SimGear>>
  overrides: TeamDataOverrides
  /**
   * The stats the play reads, kept across plays with these same builds (a rotation search's);
   * absent: read anew
   */
  calculate?: ReadsCalculation
  /** Given the counted play and the rotations it holds, for a caller that reads more of it */
  onPlay?: (sim: SimulationResult, rotations: number) => void
  /** Whether the play samples the kits' meters, which only timelines show (default: with `onPlay`) */
  recordMeters?: boolean
  /**
   * The Burst cadence to play (`measuredEnergy` measuring one); absent: the tab's Automatic ER
   * cadence (`kqmBurstEvery`, `teamBurstEvery`)
   */
  burstEvery?: Partial<Record<CharacterKey, number>>
  /** Only this one of its `kqmPlayParts` (`joinedKqmPlay`) */
  part?: KqmPlayPart
  /** Seeded samples of members with random effects, at most (default: the tab's own number) */
  samples?: number
  /**
   * Asked once the attacks and time are known: no leaves the Energy out (a rotation a search
   * already knows deals too little)
   */
  wantsEnergy?: (played: Omit<KqmPlayed, 'energy'>) => boolean
  /**
   * Whether the Energy has its hits' CRIT contexts, for a build's own Favonius chances (default);
   * without them every Favonius counts the chance the ER calculator assumes
   */
  critContexts?: boolean
}

/** The samples a KQM play has at most: builds are compared over the same ones, few tell them apart */
export const KQM_SAMPLES = 8

/** How long a play of `rotations` rotations takes each, what it waits for and who is on the field */
export function kqmPlayTimes(
  sim: KqmPlayTimes,
  rotations: number,
  members: readonly CharacterKey[]
) {
  const exactTime = sim.frames / 60 / rotations
  const field = fieldFrames(sim, members)
  return {
    rotationTime: Math.round(exactTime * 10) / 10,
    exactTime,
    stalls: rotationWaits(sim, rotations).filter((s) => s.seconds >= 0.3),
    fieldTime: Object.fromEntries(
      members.map((k) => [k, (field.get(k) ?? 0) / 60 / rotations])
    ),
  }
}

/**
 * Whether the ER calculator's rotation takes a play of its own: the one without the resets of a
 * Sacrificial weapon worn
 */
export const energyPlaysApart = (gear: KqmReplayInput['gear']) =>
  Object.values(gear).some((own) => isSacrificialWeapon(own?.weapon))

/** The parts that a team's play can be played in (none: only whole) */
export function kqmPlayParts(
  {
    constellations,
    gear,
    samples: most = KQM_SAMPLES,
  }: Pick<KqmReplayInput, 'constellations' | 'gear' | 'samples'>,
  members: readonly CharacterKey[]
): KqmPlayPart[] {
  if (!energyPlaysApart(gear)) return []
  const samples = rotationSamples(
    members,
    kitModels,
    KQM_SAMPLES,
    constellations
  )
  // (juanlab: as many samples again are played at `KQM_SAMPLES` only: another count has no `again`)
  return most === KQM_SAMPLES &&
    samples > 1 &&
    members.every((k) => kitModels[k])
    ? ['damage', 'again', 'energy']
    : ['damage', 'energy']
}

/** What both plays asked of the builds */
function askedByBoth(a: KqmPlayed, b: KqmPlayed) {
  const gearAnswers = { ...a.gearAnswers }
  for (const [ck, answers] of Object.entries(b.gearAnswers ?? {}))
    gearAnswers[ck as CharacterKey] = {
      ...gearAnswers[ck as CharacterKey],
      ...answers,
    }
  const reading = [a, b].filter((p) => p.readsStats)
  const known = reading.flatMap((p) => (p.statsRead ? [p.statsRead] : []))
  return {
    gearAnswers,
    ...(reading.length && {
      readsStats: true,
      statsRead: known.length === reading.length ? known.flat() : undefined,
    }),
  }
}

/** Both halves of a play's samples as one play */
function joinedHalves(first: KqmPlayed, other: KqmPlayed): KqmPlayed {
  const { half: a, ...played } = first
  const b = other.half
  if (!a || !b) return first
  const stalls: Record<string, number> = {}
  for (const { sim } of [a, b])
    for (const [label, frames] of Object.entries(sim.stalls ?? {}))
      stalls[label] = (stalls[label] ?? 0) + frames / 2
  const sim = { ...a.sim, frames: (a.sim.frames + b.sim.frames) / 2, stalls }
  const pace = joinedPaces(first.pace, other.pace)
  return {
    ...played,
    attacks: joinedAttacks([
      { attacks: first.attacks, buffs: a.buffs },
      { attacks: other.attacks, buffs: b.buffs },
    ]),
    ...kqmPlayTimes(
      sim,
      a.rotations,
      Object.keys(first.fieldTime ?? {}) as CharacterKey[]
    ),
    ...(pace && { pace }),
    ...askedByBoth(first, other),
  }
}

/** A play from its parts, in the order of `kqmPlayParts` */
export function joinedKqmPlay(parts: readonly KqmPlayed[]): KqmPlayed {
  const [first, ...others] = parts
  const own = others.at(-1)!
  // (as many samples again count only where the first had a reset)
  const damage =
    others.length > 1 && first.half?.sim.resetsCame
      ? joinedHalves(first, others[0])
      : first
  const { half: _, ...played } = damage
  // (no reset had a chance: its Energy is from the same play)
  if (played.energy) return played
  return {
    ...played,
    energy: own.energy,
    energyRotationTime: own.energyRotationTime,
    ...askedByBoth(damage, own),
  }
}
