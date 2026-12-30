import {
  automaticEnergyCalculator,
  calculateEnergyRecharge,
  solverEnergyTargets,
} from '@genshin-optimizer/engine/energy'
import type {
  KqmMeasuredEnergy,
  KqmQuickRun,
  KqmResult,
  KqmRunner,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  backgroundTeamReplay,
  kqmQuickRun,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type {
  ErPrice,
  OpenerPlay,
  RotationSearchSetup,
} from '@genshin-optimizer/engine/optimizers/rotation'
import {
  kqmErPrices,
  kqmRotationSearchSetup,
  openerTiming,
  teamErPrices,
  teamRotationSearchSetup,
} from '@genshin-optimizer/engine/optimizers/rotation'
import type {
  TeamOptResult,
  TeamOptShortfall,
} from '@genshin-optimizer/engine/optimizers/team'
import {
  initStatus,
  previewMeasurement,
  runTeamOpt,
  startTeamOptWorker,
  TeamOptCancelled,
  TeamOptRequirementsUnmet,
  teamOptResultGear,
  teamOptRunGear,
  teamOptUIData,
} from '@genshin-optimizer/engine/optimizers/team'
import type {
  FrameData,
  RotationMember,
  RotationTimingSettings,
  SimGear,
} from '@genshin-optimizer/engine/sim'
import type {
  BonusStats,
  RotationPace,
  RunAttackState,
} from '@genshin-optimizer/engine/team'
import {
  simTeamOf,
  teamCalculatorTargets,
  teamEnergyAuto,
  teamOptCurrentWeapons,
  teamOptExtraBuffs,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type {
  CharacterKey,
  GenderKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  TeamOpt,
  TeamOptEnergyCalculator,
} from '@genshin-optimizer/gi/db'
import { kqmRollValue } from '@genshin-optimizer/gi/solver'
import { uiInput } from '@genshin-optimizer/gi/wr'
import { kqmExactDps, kqmResultDps } from './kqmDps'
import { energyPlay, handSetCadences } from './rotationEnergy'
import type { RunFailure } from './runFailure'
import { needsWorker, runFailureOf } from './runFailure'
import { yieldToPage } from './yieldToPage'

/** The builds a search starts from: the KQM tab's shown result, or Team optimize's team build */
export type RotationSearchBase =
  | {
      tab: 'kqm'
      result: KqmResult
      /** The settings it was run with */
      teamOpt: TeamOpt
      /** How long its run took */
      seconds?: number
      rotationKey?: string
    }
  | {
      tab: 'team'
      /** The team build shown (the result, or one of its next best) */
      result: TeamOptResult
      teamOpt: TeamOpt
      seconds?: number
      rotationKey?: string
      /** The bonus stats a run ranks builds with now (the fight's averaged buffs) */
      rankingBonusStats?: {
        readonly current:
          | Partial<Record<CharacterKey, BonusStats>>
          | null
          | undefined
      }
    }

/** A tab's rotation settings: how it plays the rotation it has */
export interface TabRotation {
  opener: string
  timing: RotationTimingSettings
  frameData: FrameData
}

/** A rotation's figures as its tab shows them: its DPS, its length (s) and its pace */
export interface ShownPlay {
  dps: number
  time: number
  pace?: RotationPace
}

/** The builds a rotation search plays with: a KQM result's, or a team build of Team optimize's */
export interface RotationSearchSource {
  tab: 'kqm' | 'team'
  /** What the search plays every rotation with */
  setup: RotationSearchSetup
  /** Each member's Energy Recharge with them (%) */
  funded: Partial<Record<CharacterKey, number>>
  /** The DPS with them of the rotation they were found for, over its exact time */
  dps: number
  /** …and as the tab shows it: its DPS and its length (s) */
  shown: ShownPlay
  /**
   * Its Energy Recharge requirements are typed in, not worked out from the rotation: the builds
   * found for another rotation meet the same ones, so its needs are not priced
   */
  manualEr: boolean
  /**
   * What Energy Recharge costs them, per member (`kqmErPrices`; none: not priced, as with
   * `manualEr`)
   */
  prices: (
    pause: () => Promise<void>
  ) => Promise<Partial<Record<CharacterKey, ErPrice>>>
  /** The Energy Recharge that rotation needs with them (%), where that is worked out from it */
  er?: Partial<Record<CharacterKey, number>>
  /** Who has less Energy Recharge with them than that rotation needs, where that is worked out */
  short?: ErShort
  /** Where Team optimize's run for another rotation may begin */
  warmStart?: Pick<TeamOptResult, 'builds' | 'weapons'>
  /** What a quick KQM run for another rotation chooses from (`BuildsWay`) */
  quickRun?: KqmQuickRun
}

/** A run a search did for one rotation: what the tab has once that rotation is used */
export type FoundRun = {
  /** How long it took */
  seconds: number
  /** The settings it was run with, its own Automatic ER in them */
  teamOpt: TeamOpt
} & (
  | {
      tab: 'kqm'
      result: KqmResult
      measured?: KqmMeasuredEnergy
      /** Quick builds: the tab's run has to go on from them once the rotation is used */
      isUnfinished?: true
    }
  | {
      tab: 'team'
      result: TeamOptResult
      /** Its Automatic ER, worked out before it with the gear the members have */
      measured?: TeamOptEnergyCalculator
      /** The bonus stats its builds were ranked with */
      rankingBonusStats?: Partial<Record<CharacterKey, BonusStats>>
    }
)

/** Builds a tab found for a rotation, and how it plays that rotation with them */
export interface FoundBuilds {
  /** The Energy Recharge it needs (%), where that is worked out from the rotation */
  er?: Partial<Record<CharacterKey, number>>
  /** A source with them */
  next: RotationSearchSource
  run: FoundRun
}

/** A rotation got no builds: what stopped them */
export interface NoBuilds {
  failure: RunFailure
}

/**
 * What a rotation needs of members whose builds have less, and what those got to (%); `isFixed`: on
 * a build of their own, so none has more
 */
export type ErShort = Partial<
  Record<CharacterKey, { needs: number; reached: number; isFixed?: true }>
>

/** No builds have the Energy Recharge a rotation needs of some members */
export interface ErOutOfReach extends NoBuilds {
  short: ErShort
  /** Builds that come as near as they can: the KQM tab's, or those of members on a build of their own */
  nearest?: FoundBuilds
}

/** A rotation with the first rotation it is played with (none: just the rotation) */
export interface RotationPlayed {
  text: string
  opener?: OpenerPlay
}

/**
 * How builds are looked for from those of `from`: `quick`: about the tab's own in a fraction of the
 * time, with little to choose from and nothing they are compared with; `rest`: what those leave to
 * do for the same rotation, the tab's own run, which keeps them where it finds none better
 */
export type BuildsWay = 'quick' | 'rest'

/**
 * A tab's own builds for a rotation, as its run finds them once the rotation is used: played with
 * its first rotation, as that is meant to be counted (`openerTiming`). Nothing is saved.
 * Undefined: cancelled.
 */
export type FindBuilds = (
  rotation: RotationPlayed,
  options: {
    isCancelled: () => boolean
    /** Nothing else goes on meanwhile: it may have every thread */
    isAlone?: boolean
    onAbort?: (abort: (() => void) | undefined) => void
    /** Builds to begin at */
    from?: RotationSearchSource
    way?: BuildsWay
  }
) => Promise<FoundBuilds | ErOutOfReach | NoBuilds | undefined>

/** The tab's rotation settings once a rotation is used: its first rotation, counted or not */
export const usedSettings = (
  { timing, frameData }: TabRotation,
  opener: OpenerPlay | undefined
): TabRotation => ({
  opener: opener?.text ?? '',
  timing: openerTiming(timing, opener),
  frameData,
})

const rounded = (needs: Partial<Record<CharacterKey, number>>) =>
  Object.fromEntries(
    Object.entries(needs).map(([k, need]) => [k, Math.round(need)])
  ) as Partial<Record<CharacterKey, number>>

/** Energy Recharge (%) shown the same as what is needed is enough */
const ROUNDED = 0.5
/**
 * A run finds its members builds with what a rotation needs, but for this much, as needs are worked
 * out again with those (%); only with builds from before, Energy Recharge typed in, is it more
 */
const MOVED = 10
/** KQM builds change by whole rolls: less than one of them short (%) is as good as enough */
const KQM_ROLL = 100 * kqmRollValue('enerRech_')

const erShortfalls = (short: ErShort) =>
  Object.fromEntries(
    Object.entries(short).map(([k, { needs, reached }]) => [
      k,
      [
        {
          path: ['total', 'enerRech_'],
          value: reached / 100,
          min: needs / 100,
        } satisfies TeamOptShortfall,
      ],
    ])
  )

const shortOf = (
  members: (readonly [string, ErShort[CharacterKey] & object])[]
): { short?: ErShort } =>
  members.length ? { short: Object.fromEntries(members) } : {}

/** Each KQM result's Energy Recharge prices, worked out once */
const kqmPrices = new WeakMap<
  KqmResult,
  Promise<Partial<Record<CharacterKey, ErPrice>>>
>()
/** Each Team Optimize result's Energy Recharge prices, worked out once */
const teamPrices = new WeakMap<
  Pick<TeamOptResult, 'builds' | 'weapons' | 'after' | 'attackStates'>,
  Promise<Partial<Record<CharacterKey, ErPrice>>>
>()

interface KqmBuildArgs {
  database: ArtCharDatabase
  gender: GenderKey
  teamId: string
  names: RotationMember[]
  /** The settings a run has */
  teamOpt: TeamOpt
  saved: TabRotation
}

/** The KQM tab's builds for any rotation (`runner`: one for a whole search) */
export const kqmBuilds =
  ({
    runner,
    attackStates,
    ...args
  }: KqmBuildArgs & {
    runner: Pick<KqmRunner, 'run'>
    /** The states a KQM run gives every attack now */
    attackStates: () => readonly RunAttackState[] | undefined
  }): FindBuilds =>
  async ({ text, opener }, { isCancelled, from, way }) => {
    const { database, gender, teamId, names, teamOpt } = args
    const began = Date.now()
    const saved = usedSettings(args.saved, opener)
    const quickRun = way && from?.quickRun
    const run = await runner.run({
      ...(way === 'quick' ? quickRun : { atLeast: quickRun?.atLeast }),
      teamId,
      gender,
      teamOpt,
      attackStates: attackStates(),
      isCancelled,
      rotation: { database, teamId, gender, names, teamOpt, text, ...saved },
      fixed: handSetCadences(teamOpt.kqm?.energyCalculator),
    })
    if (!run) return undefined
    const { result, measured } = run
    const next = kqmSearchSource({ ...args, ...run, saved, quickRun })
    const found: FoundBuilds = {
      ...(next.er && { er: next.er }),
      next,
      run: {
        tab: 'kqm',
        seconds: (Date.now() - began) / 1000,
        teamOpt: run.teamOpt,
        result,
        measured,
        ...(way === 'quick' && { isUnfinished: true }),
      },
    }
    const { short } = next
    if (!short) return found
    return {
      short,
      nearest: found,
      failure: { type: 'requirements', shortfalls: erShortfalls(short) },
    }
  }

/** A KQM result's builds, as the KQM tab plays the rotation with them */
export function kqmSearchSource({
  database,
  gender,
  teamId,
  names,
  teamOpt,
  saved,
  result,
  quickRun,
}: KqmBuildArgs & {
  /** Its run's (`teamOpt`: the settings it was run with) */
  result: KqmResult
  /** What that run was given: a quick one, or the one after it for the same rotation */
  quickRun?: KqmQuickRun
}): RotationSearchSource {
  const manualEr = teamOpt.kqm?.energySource !== 'calculator'
  return {
    tab: 'kqm',
    ...(!manualEr && {
      er: rounded(
        Object.fromEntries(
          Object.entries(result.energyRecharge).map(([k, { minimum }]) => [
            k,
            minimum,
          ])
        )
      ),
    }),
    ...(!manualEr &&
      shortOf(
        Object.entries(result.energyRecharge).flatMap(
          ([k, { minimum: needs, value: reached }]) =>
            needs > reached + KQM_ROLL ? [[k, { needs, reached }] as const] : []
        )
      )),
    setup: kqmRotationSearchSetup(
      database,
      teamId,
      gender,
      names,
      teamOpt,
      result,
      saved
    ),
    funded: Object.fromEntries(
      Object.entries(result.energyRecharge).map(([k, er]) => [
        k,
        er?.value ?? 0,
      ])
    ),
    dps: kqmExactDps(result, teamOpt.rotationTime),
    shown: {
      dps: kqmResultDps(result),
      time: result.played?.rotationTime ?? teamOpt.rotationTime ?? 0,
      pace: result.played?.pace,
    },
    manualEr,
    prices: () => {
      if (manualEr) return Promise.resolve({})
      let prices = kqmPrices.get(result)
      if (!prices) {
        prices = kqmErPrices(database, teamId, gender, teamOpt, result).catch(
          () => ({})
        )
        kqmPrices.set(result, prices)
      }
      return prices
    },
    quickRun: kqmQuickRun(result, quickRun),
  }
}

interface TeamBuildArgs {
  database: ArtCharDatabase
  gender: GenderKey
  teamId: string
  names: RotationMember[]
  /** The settings a run has */
  teamOpt: TeamOpt
  saved: TabRotation
}

/** Team optimize's builds for any rotation: nothing run before, or beginning at a run's (`from`) */
export const teamBuilds =
  ({
    attackStates,
    rankingBonusStats,
    maxWorkers,
    ...args
  }: TeamBuildArgs & {
    /** What a run adds now: the states every attack gets, and the bonus stats builds are ranked with */
    attackStates: () => readonly RunAttackState[] | undefined
    rankingBonusStats: () =>
      | Partial<Record<CharacterKey, BonusStats>>
      | undefined
    /** The threads a run has: with nothing beside it, or a search's plays */
    maxWorkers: { alone: number; beside: number }
  }): FindBuilds =>
  async ({ text, opener }, { isCancelled, isAlone, onAbort, from }) => {
    const began = Date.now()
    const saved = usedSettings(args.saved, opener)
    const ranking = rankingBonusStats()
    const run = await teamRotationRun({
      ...args,
      attackStates,
      rankingBonusStats: () => ranking,
      maxWorkers: isAlone ? maxWorkers.alone : maxWorkers.beside,
      saved,
      text,
      warmStart: from?.warmStart,
      isCancelled,
      onAbort,
    })
    if (!run || 'failure' in run) return run
    const next = teamSearchSource({ ...args, ...run, saved })
    const found: FoundBuilds = {
      ...(next.er && { er: next.er }),
      next,
      run: {
        tab: 'team',
        seconds: (Date.now() - began) / 1000,
        rankingBonusStats: ranking,
        ...run,
      },
    }
    const { short } = next
    if (!short) return found
    return {
      short,
      nearest: found,
      failure: {
        type: 'requirements',
        shortfalls: {},
        kept: erShortfalls(short),
      },
    }
  }

/** What everyone holds with a Team optimize result's team build, theorycraft builds too */
function teamResultGear(
  database: ArtCharDatabase,
  teamId: string,
  result: Pick<TeamOptResult, 'builds' | 'weapons'>
) {
  const members = teamOptMembers(database, teamId)
  const builds = teamOptResultGear(database, teamId, result)
  const own = simTeamOf(members, database).gear
  const gear: Partial<Record<CharacterKey, SimGear>> = {}
  for (const { characterKey: k, isTc } of members) {
    if (isTc) {
      gear[k] = own[k]
      continue
    }
    const sets: Record<string, number> = {}
    for (const { setKey } of builds.arts[k] ?? [])
      sets[setKey] = (sets[setKey] ?? 0) + 1
    const weapon = builds.weapons[k]
    gear[k] = { sets, weapon: weapon?.key, refinement: weapon?.refinement }
  }
  return { builds, gear }
}

/**
 * What a rotation needs of everyone with a Team optimize result's team build (%), by the tab's ER
 * calculator. Sets that give Energy count for members on a build of their own: a run asks the others
 * for what they need without, as it can't tell what they will wear.
 */
function teamErNeeds(
  database: ArtCharDatabase,
  teamId: string,
  result: Pick<TeamOptResult, 'builds' | 'weapons'>,
  teamOpt: TeamOpt
): Partial<Record<CharacterKey, number>> | undefined {
  const { energyCalculator } = teamOpt
  if (!teamEnergyAuto(teamOpt) || !energyCalculator) return undefined
  const members = teamOptMembers(database, teamId)
  const { gear } = teamResultGear(database, teamId, result)
  const each = <T>(of: (k: CharacterKey, isFixed: boolean) => T) =>
    Object.fromEntries(
      members.map(({ characterKey: k, isTc }) => [
        k,
        of(k, isTc || teamOpt.keep.includes(k)),
      ])
    ) as Partial<Record<CharacterKey, NonNullable<T>>>
  const needs = calculateEnergyRecharge(
    members.map((m) => m.characterKey),
    energyCalculator,
    each((k) => gear[k]?.weapon as WeaponKey | undefined),
    each((k) => gear[k]?.refinement),
    each((k, isFixed) => (isFixed ? gear[k]?.sets : undefined))
  )
  return needs.errors.length ? undefined : solverEnergyTargets(needs)
}

/**
 * Everyone's Energy Recharge with a Team optimize result's team build (%). (A function of its own:
 * the calculation it reads is large, and `prices` would keep it as long as the source.)
 */
function teamFunded(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  teamOpt: TeamOpt,
  result: Pick<TeamOptResult, 'builds' | 'weapons'>,
  keys: readonly CharacterKey[]
): Record<CharacterKey, number> {
  const uiData = teamOptUIData(database, teamId, gender, teamOpt, result)
  return Object.fromEntries(
    keys.map((k) => [
      k,
      ((uiData?.[k]?.get(uiInput.total.enerRech_).value as number) ?? 0) * 100,
    ])
  ) as Record<CharacterKey, number>
}

/** A Team optimize result's team build, as the tab plays the rotation with it */
export function teamSearchSource({
  database,
  gender,
  teamId,
  names,
  teamOpt,
  saved,
  result,
  liveTeamOpt,
}: TeamBuildArgs & {
  /** The team build of a run with `teamOpt`, its rotation's attacks and time in it */
  result: Pick<
    TeamOptResult,
    'builds' | 'weapons' | 'after' | 'attackStates' | 'pace'
  >
  /** The tab's settings now, for the ER calculator (else `teamOpt`) */
  liveTeamOpt?: TeamOpt
}): RotationSearchSource {
  const live = liveTeamOpt ?? teamOpt
  const setupTeamOpt: TeamOpt =
    live === teamOpt
      ? teamOpt
      : {
          ...teamOpt,
          energySource: live.energySource,
          energyCalculator: live.energyCalculator,
        }
  const members = teamOptMembers(database, teamId)
  const keys = members.map((m) => m.characterKey)
  const { builds, gear } = teamResultGear(database, teamId, result)
  const time = teamOpt.rotationTime ?? 0
  const dps = time > 0 ? result.after.total / time : 0
  const manualEr = live.energySource === 'manual'
  const funded = teamFunded(database, teamId, gender, teamOpt, result, keys)
  const needs = teamErNeeds(database, teamId, result, setupTeamOpt)
  return {
    tab: 'team',
    ...(needs && { er: rounded(needs) }),
    ...shortOf(
      members.flatMap(({ characterKey: k, isTc }) => {
        const need = needs?.[k] ?? 0
        const reached = funded[k]
        const isFixed = isTc || teamOpt.keep.includes(k)
        return need > reached + (isFixed ? ROUNDED : MOVED)
          ? [
              [
                k,
                { needs: need, reached, ...(isFixed && { isFixed }) },
              ] as const,
            ]
          : []
      })
    ),
    setup: teamRotationSearchSetup(
      database,
      teamId,
      gender,
      names,
      setupTeamOpt,
      {
        ...builds,
        mainStatAssumptionLevel: teamOpt.assumeMaxMain ? 20 : 0,
        ...teamOptExtraBuffs(teamOpt, keys),
      },
      gear,
      saved,
      result.attackStates
    ),
    funded,
    dps,
    shown: { dps, time, pace: result.pace },
    manualEr,
    prices: (pause) => {
      if (manualEr) return Promise.resolve({})
      let prices = teamPrices.get(result)
      if (!prices) {
        prices = teamErPrices(
          database,
          teamId,
          gender,
          teamOpt,
          result,
          pause
        ).catch(() => ({}))
        teamPrices.set(result, prices)
      }
      return prices
    },
    warmStart: { builds: result.builds, weapons: result.weapons },
  }
}

/**
 * Team optimize's builds for another rotation, as "Generate builds" would find them once it is
 * used: the rotation played as "Use this rotation" plays it (the members' own constellations and
 * gear) for its attacks and time, the ER calculator, when the requirements come from it, filled
 * from that rotation, and a run on the inventory with the same settings (off the main thread in
 * the pooled worker when available, warm-started from the base result). Nothing is saved. Where
 * there are no builds: why, and whose Energy Recharge needs they miss, if any.
 */
export async function teamRotationRun({
  database,
  gender,
  teamId,
  names,
  teamOpt,
  text,
  saved,
  attackStates,
  rankingBonusStats,
  maxWorkers,
  warmStart,
  isCancelled,
  onAbort,
}: {
  database: ArtCharDatabase
  gender: GenderKey
  teamId: string
  names: RotationMember[]
  teamOpt: TeamOpt
  text: string
  saved: TabRotation
  attackStates: () => readonly RunAttackState[] | undefined
  rankingBonusStats: () => Partial<Record<CharacterKey, BonusStats>> | undefined
  maxWorkers: number
  warmStart?: Pick<TeamOptResult, 'builds' | 'weapons'>
  isCancelled: () => boolean
  onAbort?: (abort: (() => void) | undefined) => void
}): Promise<
  | {
      result: TeamOptResult
      teamOpt: TeamOpt
      measured?: TeamOptEnergyCalculator
    }
  | ErOutOfReach
  | NoBuilds
  | undefined
> {
  // (each replay is a long step of its own: the page paints between them)
  await yieldToPage()
  if (isCancelled()) return undefined
  const members = teamOptMembers(database, teamId)
  const keys = members.map((m) => m.characterKey)
  const own = simTeamOf(members, database)
  let nextTeamOpt = teamOpt
  let measured: TeamOptEnergyCalculator | undefined
  if (teamOpt.energySource !== 'manual') {
    // (before the play: a "Q?" is played as often as Automatic ER counts it)
    const worked = text.trim()
      ? await previewMeasurement(
          energyPlay({
            database,
            teamId,
            members,
            gender,
            names,
            team: own,
            text,
            ...saved,
          }),
          handSetCadences(teamOpt.energyCalculator),
          isCancelled
        )
      : undefined
    if (isCancelled()) return undefined
    if (worked?.energy) {
      measured = automaticEnergyCalculator(
        keys,
        teamOpt.energyCalculator,
        worked.rotationTime || teamOpt.rotationTime || 20,
        teamOpt.onField ?? keys[0],
        own.constellations,
        worked.energy
      )
      nextTeamOpt = {
        ...teamOpt,
        energySource: 'calculator',
        energyCalculator: measured,
      }
    }
  }
  // (in the replay worker, off the page, where there is one)
  const player = backgroundTeamReplay(
    {
      database,
      teamId,
      members,
      gender,
      names,
      teamOpt: nextTeamOpt,
      text,
      ...saved,
    },
    true
  )
  let played: Awaited<ReturnType<NonNullable<typeof player.replay>>> | undefined
  try {
    played = await player.replay?.({
      gear: teamOptRunGear(database, teamId, teamOpt, own.gear),
      overrides: {},
    })
  } finally {
    player.close()
  }
  if (isCancelled()) return undefined
  if (!played?.rotationTime) return { failure: { type: 'unplayable' } }
  nextTeamOpt = {
    ...nextTeamOpt,
    attacks: played.attacks,
    rotationTime: played.rotationTime,
  }
  let found: TeamOptResult | undefined
  let stopWorker: (() => void) | undefined
  let stopSolver: (() => void) | undefined
  const abort = () => {
    stopWorker?.()
    stopSolver?.()
  }
  onAbort?.(abort)
  const job = {
    teamId,
    gender,
    teamOpt: nextTeamOpt,
    rotation: { names, text, ...saved },
    attackStates: attackStates(),
    rankingBonusStats: rankingBonusStats(),
    maxWorkers,
    lowImpact:
      typeof window !== 'undefined'
        ? (window.matchMedia?.('(pointer: coarse)').matches ?? false)
        : false,
    ranking: false,
    ...(warmStart ? { warmStart, skipProvisional: true } : {}),
  }
  const updates = {
    onProgress: () => {},
    onResult: (r: TeamOptResult) => {
      found = r
    },
    onOptions: () => {},
  }
  try {
    try {
      const worker = startTeamOptWorker(database, job, updates)
      stopWorker = worker.stop
      if (isCancelled()) worker.stop()
      await worker.done
    } catch (error) {
      needsWorker(error, isCancelled())
      stopWorker = undefined
      await runTeamOpt(
        database,
        job,
        initStatus(),
        updates,
        isCancelled,
        (next) => {
          stopSolver = next
          if (isCancelled()) next?.()
        }
      )
    }
  } catch (error) {
    if (error instanceof TeamOptCancelled) return undefined
    const failure = runFailureOf(error)
    if (failure.type === 'broken') throw error
    if (error instanceof TeamOptRequirementsUnmet) {
      const needs = teamCalculatorTargets(
        keys,
        teamOptCurrentWeapons(database, members),
        nextTeamOpt
      )
      // (one who misses another stat for the Energy Recharge has all of what it needs)
      const short = keys.flatMap((k) => {
        const missed = error.shortfalls[k]
        const needed = needs?.[k] ?? 100
        const er = missed?.find(({ path }) => path.at(-1) === 'enerRech_')
        return missed && needed > 100
          ? [[k, { needs: needed, reached: er ? er.value * 100 : needed }]]
          : []
      })
      if (short.length) return { short: Object.fromEntries(short), failure }
    }
    return { failure }
  } finally {
    onAbort?.(undefined)
  }
  if (!found || isCancelled()) return undefined
  // (the rotation as the builds found play it)
  const { attacks, rotationTime, refreshedEnergyCalculator } = found
  return {
    result: found,
    ...(measured && { measured }),
    teamOpt: {
      ...nextTeamOpt,
      ...(attacks && { attacks }),
      ...(rotationTime && { rotationTime }),
      ...(refreshedEnergyCalculator && {
        energyCalculator: refreshedEnergyCalculator,
      }),
    },
  }
}
