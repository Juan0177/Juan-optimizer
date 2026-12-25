import { automaticEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import { backgroundTeamReplay } from '@genshin-optimizer/engine/optimizers/kqm'
import type {
  ErPrice,
  RotationSearchSetup,
} from '@genshin-optimizer/engine/optimizers/rotation'
import {
  kqmErPrices,
  kqmRotationSearchSetup,
  teamErPrices,
  teamRotationSearchSetup,
} from '@genshin-optimizer/engine/optimizers/rotation'
import type { TeamOptResult } from '@genshin-optimizer/engine/optimizers/team'
import {
  runTeamOpt,
  startTeamOptWorker,
  TeamOptCancelled,
  TeamOptRequirementsUnmet,
  TeamOptSetRulesUnmet,
  TeamOptSlotsUnfilled,
  TeamOptWorkerUnavailable,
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
import type { BonusStats, RunAttackState } from '@genshin-optimizer/engine/team'
import {
  simTeamOf,
  teamCalculatorTargets,
  teamOptExtraBuffs,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type {
  CharacterKey,
  GenderKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import { uiInput } from '@genshin-optimizer/gi/wr'
import type { i18n } from 'i18next'
import type { RefObject } from 'react'
import { handSetCadences } from './draftEnergy'
import { kqmExactDps, kqmRotationRun } from './rotationConfirm'
import { teamRotationEnergyAsync } from './rotationReplay'
import { initStatus } from './useTeamOptRun'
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
      rankingBonusStats?: RefObject<
        Partial<Record<CharacterKey, BonusStats>> | undefined
      >
    }

/**
 * What a rotation search plays rotations with, and how a tab finds builds of its own for one: the
 * KQM tab's (KQM builds) or Team optimize's (builds from the inventory)
 */
export interface RotationSearchSource {
  tab: 'kqm' | 'team'
  /** The builds the search plays every rotation with */
  setup: RotationSearchSetup
  /** Each member's Energy Recharge with them (%) */
  funded: Partial<Record<CharacterKey, number>>
  /** The tab's DPS with them, for the rotation they were found for */
  dps: number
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
  /** The tab's own builds for another rotation */
  confirm: FindBuilds
}

/** Builds a tab found for a rotation, and how it plays that rotation with them */
export interface FoundBuilds {
  dps: number
  /** The rotation's length (s) */
  time?: number
  /** The Energy Recharge it needs (%), where that is worked out from the rotation */
  er?: Partial<Record<CharacterKey, number>>
  /** A source with them */
  next: RotationSearchSource
}

/** No builds have the Energy Recharge a rotation needs of some members */
export interface ErOutOfReach {
  /** What it needs of them, and what their builds got to (%) */
  short: Partial<Record<CharacterKey, { needs: number; reached: number }>>
  /** The KQM tab's builds, which come as near as they can */
  nearest?: FoundBuilds
}

/**
 * A tab's own builds for a rotation, as its run would find them once the rotation is used (nothing
 * saved). Undefined: none found.
 */
export type FindBuilds = (
  text: string,
  isCancelled: () => boolean,
  onAbort?: (abort: (() => void) | undefined) => void
) => Promise<FoundBuilds | ErOutOfReach | undefined>

const rounded = (needs: Partial<Record<CharacterKey, number>>) =>
  Object.fromEntries(
    Object.entries(needs).map(([k, need]) => [k, Math.round(need)])
  ) as Partial<Record<CharacterKey, number>>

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
  i18n: i18n
  teamId: string
  names: RotationMember[]
  /** The settings a run has */
  teamOpt: TeamOpt
  saved: {
    opener: string
    timing: RotationTimingSettings
    frameData: FrameData
  }
  /** The states a KQM run gives every attack now */
  attackStates: () => readonly RunAttackState[] | undefined
}

/** The KQM tab's builds for any rotation, nothing run before */
export const kqmBuilds =
  (args: KqmBuildArgs): FindBuilds =>
  async (text, isCancelled) => {
    const result = await kqmRotationRun({
      ...args,
      text,
      attackStates: args.attackStates(),
      isCancelled,
    })
    if (!result) return undefined
    const next = kqmSearchSource({ ...args, result })
    const time = result.played?.rotationTime
    const dps = kqmExactDps(result)
    if (next.manualEr) return { dps, time, next }
    const energy = Object.entries(result.energyRecharge)
    const er = rounded(
      Object.fromEntries(energy.map(([k, { minimum }]) => [k, minimum]))
    )
    const short = energy.flatMap(([k, { minimum: needs, value: reached }]) =>
      reached + 1e-6 < needs ? [[k, { needs, reached }]] : []
    )
    const found = { dps, time, er, next }
    return short.length
      ? { short: Object.fromEntries(short), nearest: found }
      : found
  }

/** A KQM result's builds, as the KQM tab plays the rotation with them */
export function kqmSearchSource({
  result,
  gains,
  ...args
}: KqmBuildArgs & {
  /** Its run's (`teamOpt`: the settings it was run with) */
  result: KqmResult
  /** What a roll adds for its builds, where known */
  gains?: Partial<
    Record<CharacterKey, Partial<Record<SubstatKey, number | null>>>
  >
}): RotationSearchSource {
  const { database, gender, teamId, names, teamOpt, saved } = args
  const manualEr = teamOpt.kqm?.energySource !== 'calculator'
  return {
    tab: 'kqm',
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
    manualEr,
    prices: (pause) => {
      if (manualEr) return Promise.resolve({})
      let prices = kqmPrices.get(result)
      if (!prices) {
        prices = kqmErPrices(
          database,
          teamId,
          gender,
          teamOpt,
          result,
          pause,
          gains
        ).catch(() => ({}))
        kqmPrices.set(result, prices)
      }
      return prices
    },
    confirm: kqmBuilds(args),
  }
}

interface TeamBuildArgs {
  database: ArtCharDatabase
  gender: GenderKey
  teamId: string
  names: RotationMember[]
  /** The settings a run has */
  teamOpt: TeamOpt
  saved: {
    opener: string
    timing: RotationTimingSettings
    frameData: FrameData
  }
  /** What a run adds now: the states every attack gets, and the bonus stats builds are ranked with */
  attackStates: () => readonly RunAttackState[] | undefined
  rankingBonusStats: () => Partial<Record<CharacterKey, BonusStats>> | undefined
  maxWorkers: number
}

/** Team optimize's builds for any rotation: nothing run before, or beginning at a run's (`warmStart`) */
export const teamBuilds =
  (
    args: TeamBuildArgs,
    warmStart?: Pick<TeamOptResult, 'builds' | 'weapons'>
  ): FindBuilds =>
  async (text, isCancelled, onAbort) => {
    const run = await teamRotationRun({
      ...args,
      text,
      warmStart,
      isCancelled,
      onAbort,
    })
    if (!run || 'short' in run) return run
    const { database, teamId } = args
    const time = run.teamOpt.rotationTime ?? 0
    const er = teamCalculatorTargets(
      teamOptMembers(database, teamId).map((m) => m.characterKey),
      teamOptResultGear(database, teamId, run.result).weapons,
      run.teamOpt
    )
    return {
      dps: time > 0 ? run.result.after.total / time : 0,
      time,
      ...(er && { er: rounded(er) }),
      next: teamSearchSource({ ...args, ...run }),
    }
  }

/** A Team optimize result's team build, as the tab plays the rotation with it */
export function teamSearchSource({
  result,
  liveTeamOpt,
  ...args
}: TeamBuildArgs & {
  /** The team build of a run with `teamOpt`, its rotation's attacks and time in it */
  result: Pick<TeamOptResult, 'builds' | 'weapons' | 'after' | 'attackStates'>
  /** The tab's settings now, for the ER calculator and other rotations' builds (else `teamOpt`) */
  liveTeamOpt?: TeamOpt
}): RotationSearchSource {
  const { database, gender, teamId, names, teamOpt, saved } = args
  const confirmTeamOpt = liveTeamOpt ?? teamOpt
  const setupTeamOpt: TeamOpt =
    confirmTeamOpt === teamOpt
      ? teamOpt
      : {
          ...teamOpt,
          energySource: confirmTeamOpt.energySource,
          energyCalculator: confirmTeamOpt.energyCalculator,
        }
  const keys = teamOptMembers(database, teamId).map((m) => m.characterKey)
  const builds = teamOptResultGear(database, teamId, result)
  const gear: Partial<Record<CharacterKey, SimGear>> = {}
  for (const [ck, arts] of Object.entries(builds.arts)) {
    const sets: Record<string, number> = {}
    for (const art of arts ?? []) sets[art.setKey] = (sets[art.setKey] ?? 0) + 1
    const weapon = builds.weapons[ck as CharacterKey]
    gear[ck as CharacterKey] = {
      sets,
      weapon: weapon?.key,
      refinement: weapon?.refinement,
    }
  }
  const uiData = teamOptUIData(database, teamId, gender, teamOpt, result)
  const time = teamOpt.rotationTime ?? 0
  const manualEr = confirmTeamOpt.energySource === 'manual'
  return {
    tab: 'team',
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
    funded: Object.fromEntries(
      keys.map((k) => [
        k,
        ((uiData?.[k]?.get(uiInput.total.enerRech_).value as number) ?? 0) *
          100,
      ])
    ),
    dps: time > 0 ? result.after.total / time : 0,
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
    confirm: teamBuilds(
      { ...args, teamOpt: confirmTeamOpt },
      { builds: result.builds, weapons: result.weapons }
    ),
  }
}

/**
 * Team optimize's builds for another rotation, as "Generate builds" would find them once it is
 * used: the rotation played as "Use this rotation" plays it (the members' own constellations and
 * gear) for its attacks and time, the ER calculator, when the requirements come from it, filled
 * from that rotation, and a run on the inventory with the same settings (off the main thread in
 * the pooled worker when available, warm-started from the base result). Nothing is saved. Where no
 * builds meet the requirements, whose Energy Recharge needs they miss, if any.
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
  saved: {
    opener: string
    timing: RotationTimingSettings
    frameData: FrameData
  }
  attackStates: () => readonly RunAttackState[] | undefined
  rankingBonusStats: () => Partial<Record<CharacterKey, BonusStats>> | undefined
  maxWorkers: number
  warmStart?: Pick<TeamOptResult, 'builds' | 'weapons'>
  isCancelled: () => boolean
  onAbort?: (abort: (() => void) | undefined) => void
}): Promise<
  { result: TeamOptResult; teamOpt: TeamOpt } | ErOutOfReach | undefined
> {
  // (each replay is a long step of its own: the page paints between them)
  await yieldToPage()
  if (isCancelled()) return undefined
  const members = teamOptMembers(database, teamId)
  const keys = members.map((m) => m.characterKey)
  const own = simTeamOf(members, database)
  let nextTeamOpt = teamOpt
  if (teamOpt.energySource !== 'manual') {
    // (before the play: a "Q?" is played as often as Automatic ER counts it)
    const worked = await teamRotationEnergyAsync(
      {
        database,
        teamId,
        members,
        gender,
        names,
        team: own,
        text,
        saved,
        fixed: handSetCadences(teamOpt.energyCalculator),
      },
      isCancelled
    )
    if (isCancelled()) return undefined
    if (worked?.energy)
      nextTeamOpt = {
        ...teamOpt,
        energySource: 'calculator',
        energyCalculator: automaticEnergyCalculator(
          keys,
          teamOpt.energyCalculator,
          worked.rotationTime || teamOpt.rotationTime || 20,
          teamOpt.onField ?? keys[0],
          own.constellations,
          worked.energy
        ),
      }
  }
  // (in the replay worker, off the page, where there is one)
  const player = backgroundTeamReplay({
    database,
    teamId,
    members,
    gender,
    names,
    teamOpt: nextTeamOpt,
    text,
    ...saved,
  })
  let played: Awaited<ReturnType<NonNullable<typeof player.replay>>> | undefined
  try {
    played = await player.replay?.({
      gear: teamOptRunGear(database, teamId, teamOpt, own.gear),
      overrides: {},
    })
  } finally {
    player.close()
  }
  if (!played?.rotationTime) return undefined
  nextTeamOpt = {
    ...nextTeamOpt,
    attacks: played.attacks,
    rotationTime: played.rotationTime,
  }
  if (isCancelled()) return undefined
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
      if (isCancelled()) {
        worker.stop()
        return undefined
      }
      await worker.done
    } catch (error) {
      if (!(error instanceof TeamOptWorkerUnavailable) || isCancelled())
        throw error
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
    if (error instanceof TeamOptRequirementsUnmet) {
      const needs = teamCalculatorTargets(
        keys,
        Object.fromEntries(
          members.map((m) => [m.characterKey, database.weapons.get(m.weaponId)])
        ),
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
      return short.length ? { short: Object.fromEntries(short) } : undefined
    }
    if (
      error instanceof TeamOptCancelled ||
      error instanceof TeamOptSetRulesUnmet ||
      error instanceof TeamOptSlotsUnfilled
    )
      return undefined
    throw error
  } finally {
    onAbort?.(undefined)
  }
  if (!found || isCancelled()) return undefined
  // (the rotation as the builds found play it)
  const { attacks, rotationTime, refreshedEnergyCalculator } = found
  return {
    result: found,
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
