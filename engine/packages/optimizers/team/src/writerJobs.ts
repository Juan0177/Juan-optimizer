import {
  parseRotation,
  STEADY_REPEATS,
  WornGear,
} from '@genshin-optimizer/engine/sim'
import type {
  AssumedRotation,
  Snapshot,
  TeamDataOverrides,
  WrittenOptions,
  WrittenRotation,
} from '@genshin-optimizer/engine/team'
import {
  assumeRotation,
  KQM_COUNTED,
  measuredEnergyAsync,
  pagesRotation,
  replayWithEnergy,
  simulateWritten,
  simulateWrittenAsync,
  tabStartsWithoutEnergy,
  teamFavoniusCrit,
  teamRotationNodes,
  writtenAttackReader,
  writtenEnergy,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { evaluateTeamNodes, evaluateTeamRotation } from './evaluate'
import { type BareGear, memberSubstats } from './memberTarget'

export type EvaluationSettings = Parameters<typeof evaluateTeamRotation>[3]
export type ReplaySettings = Parameters<typeof replayWithEnergy>[1]
type Options = Omit<
  WrittenOptions,
  'database' | 'openerWarning' | 'current' | 'calculate'
> & {
  warnings?: Map<string, string>
}

// Only opener parse errors need translations. Neither i18n nor the database can be cloned.
export function writerOptions({
  database: _,
  openerWarning,
  current: _current,
  calculate: _calculate,
  ...options
}: WrittenOptions): Options {
  const { opener, names } = options
  const warnings = opener.trim()
    ? new Map(
        parseRotation(opener, names).warnings.map((w) => [w, openerWarning(w)])
      )
    : undefined
  return { ...options, warnings }
}

export type WriterJob =
  | {
      type: 'favonius'
      teamId: string
      gender: GenderKey
      calculator: Parameters<typeof teamFavoniusCrit>[3]
      overrides: TeamDataOverrides
    }
  | { type: 'play'; args: Options; whole: boolean }
  | { type: 'replay'; args: Options; energy: ReplaySettings }
  | { type: 'measure'; args: Options; fixed?: WrittenOptions['burstEvery'] }
  | {
      type: 'evaluate'
      teamId: string
      gender: GenderKey
      settings: EvaluationSettings
      overrides?: TeamDataOverrides
    }
  | {
      type: 'substats'
      teamId: string
      gender: GenderKey
      characterKey: CharacterKey
      gear?: BareGear
      /** The rotation assumed for a team without one (`assumeRotation`) */
      assumed?: AssumedRotation
    }

export type WriterMessage =
  | { job: WriterJob; snapshot?: Snapshot }
  | { cancel: true }

// Hit readers are functions. Recreate them against the page's database after transfer.
type Packed =
  | Extract<WrittenRotation, { sim?: never }>
  | Omit<Exclude<WrittenRotation, { sim?: never }>, 'own'>
function pack(result: WrittenRotation | undefined): Packed | undefined {
  if (!result?.sim) return result
  const { own: _, ...data } = result
  return data
}

export function restore(
  args: WrittenOptions,
  result: ReturnType<typeof pack>
): WrittenRotation | undefined {
  return result?.sim
    ? { ...result, own: writtenAttackReader(args).current }
    : result
}

const countedOf = (played: WrittenRotation) =>
  played.fromStart ?? played.countedRotations ?? KQM_COUNTED

/** Seconds per counted rotation, to 0.1 s */
const secondsOf = (played: WrittenRotation, frames: number) =>
  Math.round((frames / 60 / countedOf(played)) * 10) / 10

export function teamEnergyOf(
  args: WrittenOptions,
  played: WrittenRotation | undefined
) {
  if (!played?.sim || played.sim.frames <= 0) return undefined
  return {
    energy: writtenEnergy(
      played.sim,
      countedOf(played),
      args,
      played.fromStart === undefined,
      tabStartsWithoutEnergy(args.database, args.teamId)
    ),
    rotationTime: secondsOf(played, played.sim.frames),
  }
}

/**
 * For an Energy play made without Sacrificial Skill resets: the rotation's seconds with them, as
 * the writer and a run's DPS play it, when they change it
 */
async function withResetsTime(
  args: WrittenOptions,
  burstEvery: WrittenOptions['burstEvery'],
  rotationTime: number,
  cancelled: () => boolean
) {
  const gear = WornGear.of(args.team.gear)
  if (
    args.sacrificial !== false ||
    !args.team.members.some((member) => gear.sacrificial(member))
  )
    return undefined
  const played = await simulateWrittenAsync(
    { ...args, burstEvery, sacrificial: true, timelineOnly: true },
    cancelled
  )
  if (cancelled() || !played?.sim || played.sim.frames <= 0) return undefined
  const seconds = secondsOf(played, played.sim.frames)
  return seconds === rotationTime ? undefined : seconds
}

export async function runWriterJob(
  database: ArtCharDatabase,
  job: WriterJob,
  cancelled: () => boolean
) {
  if (job.type === 'favonius')
    return {
      type: job.type,
      chances: teamFavoniusCrit(
        database,
        job.teamId,
        job.gender,
        job.calculator,
        job.overrides
      ),
    }
  if (job.type === 'evaluate') {
    const { teamId, gender, settings, overrides } = job
    if (!overrides)
      return {
        type: job.type,
        evaluation: evaluateTeamRotation(database, teamId, gender, settings),
      }
    const { attacks, onField } = settings
    const nodes = teamRotationNodes(database, teamId, gender, {
      ...overrides,
      arts: overrides.arts ?? {},
      attacks,
      onField,
    })
    return {
      type: job.type,
      evaluation: nodes && evaluateTeamNodes(database, teamId, attacks, nodes),
    }
  }
  if (job.type === 'substats') {
    const { teamId, gender, characterKey, gear, assumed } = job
    if (assumed && pagesRotation(database, teamId) !== assumed)
      assumeRotation(database, teamId, assumed)
    return {
      type: job.type,
      substats: memberSubstats(database, teamId, gender, characterKey, gear),
    }
  }
  const { warnings, ...input } = job.args
  const args: WrittenOptions = {
    ...input,
    database,
    openerWarning: (w) => warnings?.get(w) ?? w,
  }
  if (job.type === 'measure') {
    const at = async (burstEvery: WrittenOptions['burstEvery']) => {
      if (cancelled()) return undefined
      const options = { ...args, burstEvery }
      const played = await simulateWrittenAsync(options, cancelled)
      const measured = cancelled() ? undefined : teamEnergyOf(options, played)
      return measured && { ...measured, burstEvery }
    }
    const measured = args.burstEvery
      ? await at(args.burstEvery)
      : await measuredEnergyAsync(
          args.members.map((m) => m.characterKey),
          at,
          job.fixed
        )
    if (!measured) return { type: job.type, result: measured }
    const { burstEvery, ...result } = measured
    const sacrificialRotationTime = await withResetsTime(
      args,
      burstEvery,
      result.rotationTime,
      cancelled
    )
    return {
      type: job.type,
      result:
        sacrificialRotationTime === undefined
          ? result
          : { ...result, sacrificialRotationTime },
    }
  }
  if (job.type === 'replay') {
    const result = await replayWithEnergy(args, job.energy, cancelled)
    return {
      type: job.type,
      result: result && { ...result, played: pack(result.played) },
    }
  }
  const result = await simulateWrittenAsync(args, cancelled)
  const whole =
    job.whole &&
    result?.counted &&
    result.fromStart === undefined &&
    !cancelled()
      ? simulateWritten({
          ...args,
          repeats: STEADY_REPEATS,
          keep: 'play',
          samples: 1,
          timelineOnly: true,
        })
      : undefined
  return { type: job.type, result: pack(result), whole: pack(whole) }
}

export type WriterReply = Awaited<ReturnType<typeof runWriterJob>>
