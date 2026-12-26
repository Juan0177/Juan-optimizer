import type {
  SensitivityLevel,
  SensitivityTalent,
  TeamOptResult,
} from '@genshin-optimizer/engine/optimizers/team'
import { teamSensitivity } from '@genshin-optimizer/engine/optimizers/team'
import type {
  CharacterKey,
  GenderKey,
  KqmStandardKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import { kqmTeamSensitivity } from './kqmSensitivity'
import type { KqmResult } from './kqmTypes'

/**
 * A cell of the "What raises team damage" table, per member (a talent at its highest:
 * `talentLast` the team's damage one level lower, for what its last level adds, and
 * `talentLevel` that highest level)
 */
export type SensitivityRow =
  | `sub:${SubstatKey}`
  | `talent:${SensitivityTalent}`
  | `talentLast:${SensitivityTalent}`
  | `talentLevel:${SensitivityTalent}`
  | `level:${SensitivityLevel}`
  | `standard:${KqmStandardKey}`

/**
 * One step of the table: rolls of a member's substats, one more talent level or level, or (KQM's
 * builds) the artifacts of some members at another standard
 */
export type SensitivityJob =
  | { member: CharacterKey; substats: SubstatKey[] }
  | { member: CharacterKey; talent: SensitivityTalent }
  | { member: CharacterKey; level: SensitivityLevel }
  | { members: CharacterKey[]; standard: KqmStandardKey }

export interface SensitivityArgs {
  teamId: string
  gender: GenderKey
  /** The settings the result was found with */
  teamOpt: TeamOpt
  /** A Team optimize result, or KQM's */
  subject:
    | { kqm: Pick<KqmResult, 'builds' | 'constellations' | 'played'> }
    | {
        result: Pick<
          TeamOptResult,
          'builds' | 'weapons' | 'attackStates' | 'attacks'
        >
      }
}

/**
 * The team's damage per row of a job (undefined: the change cannot be made; `talentLevel`: a
 * talent's level)
 */
export type SensitivityTotals = Partial<
  Record<SensitivityRow, number | undefined>
>

/**
 * `teamSensitivity` (or `kqmTeamSensitivity`) by jobs: `base` is the result's damage, `run` a
 * job's damage with its change
 */
export function sensitivityJobs(
  database: ArtCharDatabase,
  { teamId, gender, teamOpt, subject }: SensitivityArgs
) {
  const kqm = 'kqm' in subject
  const sensitivity = kqm
    ? kqmTeamSensitivity(database, teamId, gender, teamOpt, subject.kqm)
    : teamSensitivity(database, teamId, gender, teamOpt, subject.result)
  return {
    base: sensitivity.base,
    run(job: SensitivityJob): SensitivityTotals | Promise<SensitivityTotals> {
      if ('standard' in job)
        return kqm
          ? (sensitivity as ReturnType<typeof kqmTeamSensitivity>)
              .standard(job.members, job.standard)
              // (one that cannot be found leaves its cell empty, the others go on)
              .catch(() => undefined)
              .then((total) => ({ [`standard:${job.standard}`]: total }))
          : {}
      const member = sensitivity.members.find(
        (m) => m.characterKey === job.member
      )
      if (!member) return {}
      if ('substats' in job) {
        const totals: Partial<Record<SubstatKey, number>> = kqm
          ? (sensitivity as ReturnType<typeof kqmTeamSensitivity>).substats(
              member,
              job.substats
            )
          : sensitivity.substats(member)
        return Object.fromEntries(
          job.substats.map((key) => [`sub:${key}`, totals[key]])
        )
      }
      if ('talent' in job) {
        const up = sensitivity.character(member, { talent: job.talent })
        return {
          [`talent:${job.talent}`]: up,
          ...(up === undefined && {
            [`talentLast:${job.talent}`]: sensitivity.character(member, {
              talentBelow: job.talent,
            }),
            [`talentLevel:${job.talent}`]: sensitivity.talentLevel(
              member,
              job.talent
            ),
          }),
        }
      }
      return {
        [`level:${job.level}`]: sensitivity.character(member, {
          level: job.level,
        }),
      }
    },
  }
}
