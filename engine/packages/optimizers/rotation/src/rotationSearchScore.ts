import {
  calculateEnergyRecharge,
  defaultEnergyCalculator,
  solverEnergyTargets,
  syncEnergyCalculator,
  UNREACHABLE_OPENING_ER,
  withRotationEnergy,
} from '@genshin-optimizer/engine/energy'
import type {
  FrameData,
  RotationMember,
  RotationTimingSettings,
  SimGear,
  SimulationResult,
} from '@genshin-optimizer/engine/sim'
import { DEFAULT_SWAP_FRAMES } from '@genshin-optimizer/engine/sim'
import type {
  RunAttackState,
  TeamDataOverrides,
} from '@genshin-optimizer/engine/team'
import {
  burstEveryMeasured,
  kqmBurstEvery,
  rotationCalculation,
  rotationDamage,
  teamBurstEvery,
  teamOptMembers,
  withAttackStates,
  writtenKqmReplay,
  writtenTeamReplay,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  TeamOpt,
  TeamOptEnergyCalculator,
} from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import { rotationProfile } from './rotationProfile'
import type { RotationScore } from './rotationSearch'

/**
 * What a rotation search plays its rotations with: the tab's saved opener, timing and frame data,
 * and the builds shown (`kqmRotationSearchSetup`, `teamRotationSearchSetup`): their
 * constellations, gear and calculation data. Plain data, so a worker gets it as it is.
 */
export interface RotationSearchSetup {
  /** As the KQM tab plays the rotation (default), or as Team optimize does (`writtenTeamReplay`) */
  play?: 'kqm' | 'team'
  teamId: string
  gender: GenderKey
  names: RotationMember[]
  teamOpt: TeamOpt
  opener: string
  timing: RotationTimingSettings
  frameData: FrameData
  constellations: Partial<Record<CharacterKey, number>>
  gear: Partial<Record<CharacterKey, SimGear>>
  /** The builds as team data (`kqmTeamOverrides`) */
  overrides: TeamDataOverrides
  /** States every attack gets (Team optimize's run's, `TeamOptResult.attackStates`) */
  attackStates?: RunAttackState[]
  /** A fight is scored (`fightObjective`): the profile has its damage by element and applications */
  fight?: boolean
  /**
   * What the simulation plays the rotation with, when not the builds (Team optimize: the members'
   * own gear and stats, as "Use this rotation" plays it; the builds count only for its damage)
   */
  sim?: {
    gear: Partial<Record<CharacterKey, SimGear>>
    overrides: TeamDataOverrides
  }
}

/**
 * An opener played instead of the setup's: its text, and whether it is counted as the first of the
 * rotations counted from the start (`RotationTimingSettings.countOpener`) rather than played before
 * them
 */
export interface OpenerPlay {
  text: string
  counted?: boolean
}

/**
 * How much of the stats and damage a player keeps before they start over, in characters of their
 * keys (a player of a full search, one of eight in the tab, would fill the tab's memory)
 */
const KEPT_CHARS = 40_000_000
/** What an attack's damage kept counts as, in characters: its hashed key and the entry */
const DAMAGE_ENTRY = 100

/** A 128-bit hash of a string (cyrb128) */
function hash128(text: string) {
  let h1 = 1779033703
  let h2 = 3144134277
  let h3 = 1013904242
  let h4 = 2773480762
  for (let i = 0; i < text.length; i++) {
    const k = text.charCodeAt(i)
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067)
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233)
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213)
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179)
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067)
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233)
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213)
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179)
  h1 ^= h2 ^ h3 ^ h4
  return `${(h1 >>> 0).toString(36)}.${((h2 ^ h1) >>> 0).toString(36)}.${((h3 ^ h1) >>> 0).toString(36)}.${((h4 ^ h1) >>> 0).toString(36)}`
}

/**
 * Damage by attack, kept by a hash of its key: the key has the attack's states, kilobytes with
 * many, and a search plays tens of thousands
 */
class DamageKept extends Map<string, number> {
  override get(key: string) {
    return super.get(hash128(key))
  }
  override has(key: string) {
    return super.has(hash128(key))
  }
  override set(key: string, value: number) {
    return super.set(hash128(key), value)
  }
}

/**
 * Whether the tab works its Energy Recharge out from the rotation (its calculator, "Automatic"),
 * not from requirements typed in: then a Burst cadence the calculator measures is played too
 */
const fromCalculator = (setup: RotationSearchSetup) =>
  setup.play === 'team'
    ? setup.teamOpt.energySource !== 'manual'
    : setup.teamOpt.kqm?.energySource === 'calculator'

/** The weapons a setup's members play the rotation with: their own actions for a search ("E!") */
export const heldWeapons = (
  setup: RotationSearchSetup
): Partial<Record<CharacterKey, string>> =>
  Object.fromEntries(
    Object.entries(setup.sim?.gear ?? setup.gear).flatMap(([k, g]) =>
      g?.weapon ? [[k, g.weapon]] : []
    )
  )

/**
 * The members whose Burst cadence the tab's calculator has set by hand: played so whatever a
 * rotation writes, so a search leaves their Bursts as written
 */
export function handSetCadence(setup: RotationSearchSetup): CharacterKey[] {
  const calculator =
    setup.play === 'team'
      ? setup.teamOpt.energyCalculator
      : setup.teamOpt.kqm?.energyCalculator
  if (!calculator || !fromCalculator(setup)) return []
  return (
    Object.entries(calculator.members) as [
      CharacterKey,
      TeamOptEnergyCalculator['members'][CharacterKey],
    ][]
  ).flatMap(([k, m]) => (m?.edited?.includes('burstEvery') ? [k] : []))
}

/** The tab's settings with its ER calculator replaced, as the tab saves it once a rotation is used */
const withCalculator = (
  setup: RotationSearchSetup,
  energyCalculator: TeamOptEnergyCalculator
): TeamOpt =>
  setup.play === 'team'
    ? { ...setup.teamOpt, energySource: 'calculator', energyCalculator }
    : {
        ...setup.teamOpt,
        kqm: {
          ...(setup.teamOpt.kqm ?? defaultTeamOptKqm),
          energySource: 'calculator',
          energyCalculator,
        },
      }

/** The Burst cadences a tab's settings play (`teamBurstEvery`, `kqmBurstEvery`) */
const playedCadence = (setup: RotationSearchSetup, teamOpt: TeamOpt) =>
  setup.play === 'team' ? teamBurstEvery(teamOpt) : kqmBurstEvery(teamOpt.kqm)

const sameCadence = (
  a: Partial<Record<CharacterKey, number>> | undefined,
  b: Partial<Record<CharacterKey, number>> | undefined
) => JSON.stringify(a ?? {}) === JSON.stringify(b ?? {})

/**
 * A rotation search's player: a written rotation played as the KQM tab plays it, with the
 * setup's builds, and its DPS, Energy Recharge needs, warnings and profile (`rotationProfile`).
 * With the tab's calculator, a rotation whose play measures another Burst cadence (a "Q?" every
 * 2nd) is played again at it, as the tab plays it once it is used. The stats the simulation reads
 * and each attack's damage are kept across the rotations it plays (`kept` characters of them).
 */
export function rotationScorer(
  database: ArtCharDatabase,
  setup: RotationSearchSetup,
  kept = KEPT_CHARS
) {
  const { teamId, gender, names, teamOpt, gear, overrides } = setup
  const members = teamOptMembers(database, teamId)
  const keys = members.map((m) => m.characterKey)
  const weapons = Object.fromEntries(
    Object.entries(gear).flatMap(([k, g]) => (g?.weapon ? [[k, g.weapon]] : []))
  )
  const refinements = Object.fromEntries(
    Object.entries(gear).map(([k, g]) => [k, g?.refinement])
  )
  const sets = Object.fromEntries(
    Object.entries(gear).map(([k, g]) => [k, g?.sets])
  )
  const sim = setup.sim ?? { gear, overrides }
  const savedCalc =
    setup.play === 'team'
      ? teamOpt.energyCalculator
      : teamOpt.kqm?.energyCalculator
  const cadenceFromCalculator = fromCalculator(setup)
  const savedCadence = playedCadence(setup, teamOpt)
  let calculate = rotationCalculation(database, teamId, gender, sim.overrides)
  let damage = new DamageKept()
  return (
    text: string,
    swapOffset = 0,
    openerPlay?: OpenerPlay
  ): RotationScore | undefined => {
    if (damage.size * DAMAGE_ENTRY + calculate.kept() > kept) {
      calculate = rotationCalculation(database, teamId, gender, sim.overrides)
      damage = new DamageKept()
    }
    const opener = openerPlay?.text ?? setup.opener
    const timing =
      swapOffset || openerPlay?.counted
        ? {
            ...setup.timing,
            ...(swapOffset
              ? {
                  swapFrames: Math.max(
                    1,
                    (setup.timing.swapFrames ?? DEFAULT_SWAP_FRAMES) +
                      swapOffset
                  ),
                }
              : {}),
            ...(openerPlay?.counted ? { countOpener: true } : {}),
          }
        : setup.timing
    const warnings: string[] = []
    let counted: { sim: SimulationResult; rotations: number } | undefined
    const play = (
      settings: TeamOpt,
      burstEvery?: Partial<Record<CharacterKey, number>>
    ) => {
      warnings.length = 0
      return (setup.play === 'team' ? writtenTeamReplay : writtenKqmReplay)({
        database,
        teamId,
        members,
        gender,
        names,
        teamOpt: settings,
        text,
        opener,
        timing,
        frameData: setup.frameData,
        warnings,
      })?.({
        constellations: setup.constellations,
        gear: sim.gear,
        overrides: sim.overrides,
        calculate,
        ...(burstEvery !== undefined && { burstEvery }),
        onPlay: (played, rotations) => {
          counted = { sim: played, rotations }
        },
      })
    }
    const calculatorOf = (played: NonNullable<ReturnType<typeof play>>) => {
      const time = played.rotationTime ?? 0
      const energyTime = played.energyRotationTime ?? time
      return {
        ...withRotationEnergy(
          savedCalc
            ? syncEnergyCalculator(
                keys,
                savedCalc,
                energyTime,
                teamOpt.onField ?? keys[0],
                setup.constellations
              )
            : defaultEnergyCalculator(keys, time),
          keys,
          played.energy!
        ),
        rotationTime: energyTime,
      }
    }
    let played = play(teamOpt)
    let calculator = played?.energy ? calculatorOf(played) : undefined
    if (played && calculator && cadenceFromCalculator) {
      const measured = withCalculator(setup, calculator)
      const inferred = burstEveryMeasured(keys, played.energy)
      const handSet = Object.fromEntries(
        Object.entries(calculator.members).flatMap(([k, m]) =>
          m?.edited?.includes('burstEvery') ? [[k, m.burstEvery] as const] : []
        )
      ) as Partial<Record<CharacterKey, number>>
      const combined = Object.fromEntries(
        keys.map((k) => [k, handSet[k] ?? inferred?.[k] ?? 1])
      ) as Partial<Record<CharacterKey, number>>
      const nextCadence = Object.values(combined).some((n) => n !== 1)
        ? combined
        : undefined
      if (!sameCadence(nextCadence, savedCadence)) {
        played = play(measured, nextCadence ?? {})
        calculator = played?.energy ? calculatorOf(played) : undefined
      }
    }
    const time = played?.rotationTime
    const exactTime = played?.exactTime ?? time
    if (!played || !time || !exactTime) return undefined
    const attacks = withAttackStates(played.attacks, setup.attackStates)
    const dealt = rotationDamage(
      database,
      teamId,
      gender,
      {
        ...overrides,
        arts: overrides.arts ?? {},
        attacks,
      },
      damage
    )
    const result = calculator
      ? calculateEnergyRecharge(
          keys,
          calculator,
          weapons as never,
          refinements as never,
          sets as never
        )
      : undefined
    const er = result ? rotationErNeeds(result) : {}
    return {
      dps: (dealt?.total ?? 0) / exactTime,
      time,
      er: Object.fromEntries(
        Object.entries(er).map(([k, v]) => [k, Math.round(v as number)])
      ),
      warnings: [...new Set(warnings)],
      waits: played.stalls,
      ...(counted &&
        dealt && {
          profile: rotationProfile(
            counted.sim,
            counted.rotations,
            played.fieldTime ?? {},
            dealt,
            attacks,
            played.energy,
            setup.fight
          ),
        }),
    }
  }
}

/**
 * A rotation's Energy Recharge needs as the search compares them: a need no ER meets (the steady
 * one's or an opening's) is unreachable, not left out, which `energyFits` and `erCostOf` would
 * take for 100%
 */
export function rotationErNeeds(
  result: ReturnType<typeof calculateEnergyRecharge>
) {
  const er: Partial<Record<CharacterKey, number>> = solverEnergyTargets(result)
  for (const [k, member] of Object.entries(result.members))
    if (member && !Number.isFinite(member.required))
      er[k as CharacterKey] = UNREACHABLE_OPENING_ER
  return er
}
