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
import {
  DEFAULT_SWAP_FRAMES,
  parseRotation,
  rotationWords,
} from '@genshin-optimizer/engine/sim'
import type {
  KqmPlayed,
  RunAttackState,
  TeamDataOverrides,
} from '@genshin-optimizer/engine/team'
import {
  buildDamage,
  measuredEnergy,
  measuresItself,
  rotationCalculation,
  tabStartsWithoutEnergy,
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
import type { RotationScore } from './rotationCandidate'
import type { OpenerPlay } from './rotationFirst'
import { automaticOpener, fightStart } from './rotationFirst'
import { rotationProfile } from './rotationProfile'
import { burstUses } from './rotationWordParts'

/** How many rotations each member's Burst comes back in */
type Cadence = Partial<Record<CharacterKey, number>>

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
  /** Every rotation is played with an opener of its own (`automaticOpener`) instead of `opener` */
  automaticOpeners?: boolean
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
 * How much of the stats and damage a player keeps before they start over, in characters of their
 * keys (a player of a full search, one of eight in the tab, would fill the tab's memory)
 */
const KEPT_CHARS = 40_000_000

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

/** How a rotation is played: as the setup does, but for these */
export interface RotationPlayOptions {
  /** Swaps this many frames longer (shorter) */
  swapOffset?: number
  /** Played before it instead of the setup's; an empty one is none */
  opener?: OpenerPlay
  /** Only its first rotations, counted from the start (`RotationTimingSettings.rotations`) */
  rotations?: number
  /**
   * The DPS a rotation is worth anything from: one below it is given without its Energy and
   * profile (`RotationScore.low`), which take a good part of a play
   */
  least?: number
  /** Samples of members with random effects, at most (default: the tab's own number) */
  samples?: number
  /**
   * With a Burst used only when ready, it is played at the cadence that most likely comes of it
   * first, and kept if it agrees: one play instead of two or more (a search's many tries)
   */
  likely?: boolean
}

/**
 * The cadence a rotation's play most likely measures, undefined where it has no Burst used only
 * when ready to measure one of: a member's only Burst, never skipped, counts every 2nd rotation
 * (`copyBurstCadence`); with others beside it, every one
 */
function likelyCadence(
  text: string,
  names: readonly RotationMember[]
): Cadence | undefined {
  const bursts = new Map<CharacterKey, boolean[]>()
  for (const { characterKey, actions } of parseRotation(text, names).steps)
    bursts.set(characterKey, [
      ...(bursts.get(characterKey) ?? []),
      ...burstUses(actions).map((b) => b.optional),
    ])
  if (![...bursts.values()].flat().includes(true)) return undefined
  return Object.fromEntries(
    [...bursts].flatMap(([k, optional]) =>
      optional.length === 1 && optional[0] ? [[k, 2]] : []
    )
  )
}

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
  const handSet = Object.fromEntries(
    handSetCadence(setup).map((k) => [k, savedCalc?.members[k]?.burstEvery])
  ) as Cadence
  const start = fightStart(
    setup.timing,
    tabStartsWithoutEnergy(database, teamId, setup.play !== 'team', teamOpt)
  )
  const calculation = () =>
    rotationCalculation(database, teamId, gender, sim.overrides)
  const damageWithBuilds = () =>
    buildDamage(database, teamId, gender, {
      ...overrides,
      arts: overrides.arts ?? {},
    })
  let calculate = calculation()
  let damageOf = damageWithBuilds()
  return (
    text: string,
    {
      swapOffset = 0,
      opener: given,
      rotations,
      least,
      samples,
      likely,
    }: RotationPlayOptions = {}
  ): RotationScore | undefined => {
    if (damageOf.kept() + calculate.kept() > kept) {
      calculate = calculation()
      damageOf = damageWithBuilds()
    }
    const play =
      given ??
      (setup.automaticOpeners
        ? (automaticOpener(rotationWords(text, names), start) ?? { text: '' })
        : undefined)
    const timing: RotationTimingSettings = {
      ...setup.timing,
      ...(rotations !== undefined && { rotations }),
      ...(swapOffset && {
        swapFrames: Math.max(
          1,
          (setup.timing.swapFrames ?? DEFAULT_SWAP_FRAMES) + swapOffset
        ),
      }),
      ...(play && { countOpener: !!play.counted }),
    }
    const warnings: string[] = []
    const replay = (
      setup.play === 'team' ? writtenTeamReplay : writtenKqmReplay
    )({
      database,
      teamId,
      members,
      gender,
      names,
      teamOpt,
      text,
      opener: play?.text ?? setup.opener,
      timing,
      frameData: setup.frameData,
      warnings,
    })
    if (!replay) return undefined
    const deal = ({ attacks, exactTime }: Omit<KqmPlayed, 'energy'>) => {
      const own = withAttackStates(attacks, setup.attackStates)
      const damage = damageOf(own)
      const low =
        least !== undefined &&
        !!exactTime &&
        (damage?.total ?? 0) / exactTime < least
      return { attacks: own, damage, low }
    }
    /** One play, at a Burst cadence (undefined: the tab's); `scored`: this is the one to score */
    const playAt = (burstEvery: Cadence | undefined, scored: boolean) => {
      const own: {
        counted?: { sim: SimulationResult; rotations: number }
        dealt?: ReturnType<typeof deal>
      } = {}
      const played = replay({
        constellations: setup.constellations,
        gear: sim.gear,
        overrides: sim.overrides,
        calculate,
        recordMeters: false,
        critContexts: !!savedCalc?.favoniusCrit,
        samples,
        ...(burstEvery !== undefined && { burstEvery }),
        ...(scored && {
          wantsEnergy: (played) => !(own.dealt = deal(played)).low,
        }),
        onPlay: (sim, rotations) => {
          own.counted = { sim, rotations }
        },
      })
      return { ...played, ...own, warnings: warnings.splice(0) }
    }
    const calculatorOf = (played: ReturnType<typeof playAt>) => {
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
    const expected = cadenceFromCalculator
      ? likelyCadence(text, names)
      : undefined
    const playLikely = (at: Cadence) => {
      const own = playAt(at, true)
      return own.dealt?.low || measuresItself(keys, own.energy, at, handSet)
        ? own
        : undefined
    }
    // (only an optional Burst has a cadence to measure, any other rotation is played as set: which
    // of its plays is kept is known by their Energy)
    const played = expected
      ? ((likely ? playLikely({ ...expected, ...handSet }) : undefined) ??
        measuredEnergy(keys, (at) => playAt(at ?? {}, false), handSet))
      : playAt(cadenceFromCalculator ? handSet : undefined, true)
    const time = played?.rotationTime
    const exactTime = played?.exactTime ?? time
    if (!played || !time || !exactTime) return undefined
    const { attacks, damage, low: tooLow } = played.dealt ?? deal(played)
    const score = {
      dps: (damage?.total ?? 0) / exactTime,
      time,
      warnings: [...new Set(played.warnings)],
      waits: played.stalls,
    }
    if (tooLow) return { ...score, er: {}, low: true }
    const needs =
      played.energy &&
      calculateEnergyRecharge(
        keys,
        calculatorOf(played),
        weapons as never,
        refinements as never,
        sets as never
      )
    const waiting = keys.filter((k) => needs?.waiting?.[k])
    return {
      ...score,
      er: Object.fromEntries(
        Object.entries(needs ? rotationErNeeds(needs) : {}).map(([k, v]) => [
          k,
          Math.round(v as number),
        ])
      ),
      ...(waiting.length && { waiting }),
      ...(played.counted &&
        damage && {
          profile: rotationProfile(
            played.counted.sim,
            played.counted.rotations,
            played.fieldTime ?? {},
            damage,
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
