import { parseRotation, STEADY_REPEATS } from '@genshin-optimizer/engine/sim'
import type {
  Snapshot,
  TeamDataOverrides,
  WrittenOptions,
  WrittenRotation,
} from '@genshin-optimizer/engine/team'
import {
  KQM_COUNTED,
  measuredEnergyAsync,
  replayWithEnergy,
  simulateWritten,
  simulateWrittenAsync,
  tabStartsWithoutEnergy,
  teamFavoniusCrit,
  teamRotationNodes,
  writtenAttackReader,
  writtenEnergy,
} from '@genshin-optimizer/engine/team'
import type { GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { evaluateTeamNodes, evaluateTeamRotation } from './evaluate'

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

export function teamEnergyOf(
  args: WrittenOptions,
  played: WrittenRotation | undefined
) {
  if (!played?.sim || played.sim.frames <= 0) return undefined
  const counted = played.fromStart ?? played.countedRotations ?? KQM_COUNTED
  return {
    energy: writtenEnergy(
      played.sim,
      counted,
      args,
      played.fromStart === undefined,
      tabStartsWithoutEnergy(args.database, args.teamId)
    ),
    rotationTime: Math.round((played.sim.frames / 60 / counted) * 10) / 10,
  }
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
      return cancelled() ? undefined : teamEnergyOf(options, played)
    }
    const result = args.burstEvery
      ? await at(args.burstEvery)
      : await measuredEnergyAsync(
          args.members.map((m) => m.characterKey),
          at,
          job.fixed
        )
    return { type: job.type, result }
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
