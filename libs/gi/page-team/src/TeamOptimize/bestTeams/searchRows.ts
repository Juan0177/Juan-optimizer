// juanlab: find the best teams, a team's row: its DPS, sources, rolls and place
import type {
  KqmBuild,
  KqmResult,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  kqmBuildRollTotals,
  kqmBuildRollValue,
  kqmRollCounts,
  kqmTeamOverrides,
  kqmValues,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { teamRotationNodes } from '@genshin-optimizer/engine/team'
import type {
  CharacterKey,
  GenderKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import type { KqmStandard } from '@genshin-optimizer/gi/solver'
import { constant, optimize, precompute, sum } from '@genshin-optimizer/gi/wr'
import type { CandidateTeam } from './candidateTeam'
import type { MemberSource, SourceMode } from './memberSource'
import { standardRolls } from './rollChoice'
import type { ChosenRotation } from './rotationFor'
import { mayLoseAttacks } from './storedAttacks'
import type { SkippedBursts } from './uncharged'
import type { WeaponSettings } from './weaponSettings'

type OwnFrom = Extract<MemberSource, { kind: 'own' }>['from']

export type RowSource =
  /**
   * `from`: the build chosen in the open team, the gear worn, a TC build saved by the user, or one made of the
   * free pieces. `team`: the name of the team its
   * switches and bonus stats are from, when not the open one
   */
  | { kind: 'own'; from: OwnFrom; team?: string }
  /** The rolls it holds on stats it uses, of those the standard gives */
  | { kind: 'tc'; rolls: number; asked: number }

export type RowGear = Partial<
  Record<
    CharacterKey,
    { weaponId: string; artifactIds: string[]; buildTcId?: string }
  >
>

/** The weapon and artifacts of the real builds among a team's sources */
export const gearOf = (sources: CandidateTeam['sources']): RowGear =>
  Object.fromEntries(
    Object.entries(sources).flatMap(([k, source]) =>
      source.kind === 'own'
        ? [
            [
              k,
              {
                weaponId: source.weaponId,
                artifactIds: source.artifactIds,
                ...(source.buildTcId && { buildTcId: source.buildTcId }),
              },
            ],
          ]
        : []
    )
  )

export interface BestTeamRow {
  /** The main first */
  members: CharacterKey[]
  /** `total` over `seconds`, as the tabs show it */
  dps: number
  /** Its damage per rotation and the rotation's seconds, rounded to 0.1 as the tabs show them */
  total: number
  seconds: number
  /** Rows of one stage are not to be compared with the other's */
  stage: 'estimate' | 'full'
  rotation: ChosenRotation
  /** The written rotation's saved timing (JSON; '': none) */
  timing: string
  sources: Partial<Record<CharacterKey, RowSource>>
  /** What the real members were played with: a save checks that it is still so */
  gear: RowGear
  /** Members under the ER the rotation asks (real builds are not changed): ranked after the others */
  erShort: CharacterKey[]
  /** The Bursts it was played without, for want of Energy (`SearchSetting.skipUncharged`) */
  skipped?: SkippedBursts
  /** Of `erShort`, who loses Bursts all the same: the others only have them late (`skipUncharged`) */
  uncharged?: CharacterKey[]
  /**
   * Members expected to have more attacks than Team optimize keeps (`mayLoseAttacks`): it drops the
   * others, so the team shows less damage there than here
   */
  overCap: CharacterKey[]
  /** The open team itself */
  current: boolean
  /** What its TC builds were made with */
  standard: KqmStandard
  /** The search's, absent when it had none (`SearchSetting`) */
  mode?: SourceMode
  weapons?: WeaponSettings
  result: KqmResult
}

/** Its DPS over the time as played, not rounded: between two teams of the same DPS only */
const exactDps = ({ total, seconds, result }: BestTeamRow) =>
  total / (result.played?.exactTime ?? seconds)

/** The best first: full runs before estimates, in each those short of Energy Recharge last */
export const byRank = (a: BestTeamRow, b: BestTeamRow) =>
  Number(b.stage === 'full') - Number(a.stage === 'full') ||
  Number(!!a.erShort.length) - Number(!!b.erShort.length) ||
  b.dps - a.dps ||
  exactDps(b) - exactDps(a)

const ROLL_TOLERANCE = 1e-9

/**
 * The team's damage per rotation as the run counted it, by the stats of one TC member's build
 * (`kqmValues`). The real members' bonus stats and switches are in it once: `kqmTeamOverrides` has
 * them, and the nodes add none of their own
 */
export function teamDamage(
  database: ArtCharDatabase,
  { teamId, teamOpt }: { teamId: string; teamOpt: TeamOpt },
  gender: GenderKey,
  result: KqmResult,
  characterKey: CharacterKey
): (values: Record<string, number>) => number {
  const overrides = kqmTeamOverrides(database, teamId, teamOpt, result)
  const nodes = teamRotationNodes(database, teamId, gender, {
    ...overrides,
    arts: overrides.arts ?? {},
    dyn: characterKey,
    attacks: result.played?.attacks ?? teamOpt.attacks,
    onField: teamOpt.onField,
  })
  const [objective] = optimize(
    [
      nodes?.terms.length
        ? sum(...nodes.terms.map((t) => t.node))
        : constant(0),
    ],
    {},
    ({ path: [p] }) => p !== 'dyn'
  )
  const compute = precompute([objective!], {}, (r) => r.path[1], 1)
  return (values) => compute([{ values }] as never)[0]!
}

/**
 * The rolls of a TC build that do something: those on stats that add to the team's damage, and
 * Energy Recharge up to what the member needs. (Its pieces are full whatever it uses: the rest is
 * filler.) `asked`: what the standard gives
 */
export function tcRolls(
  database: ArtCharDatabase,
  { teamId, teamOpt }: { teamId: string; teamOpt: TeamOpt },
  gender: GenderKey,
  standard: KqmStandard,
  result: KqmResult,
  characterKey: CharacterKey
): { rolls: number; asked: number } {
  const build = result.builds[characterKey]
  const held =
    build && (kqmRollCounts(build)?.wanted ?? untieredRolls(build, standard))
  if (!build || !held) return { rolls: 0, asked: standardRolls(standard, 0) }
  const damage = teamDamage(
    database,
    { teamId, teamOpt },
    gender,
    result,
    characterKey
  )
  const values = kqmValues(build)
  const base = damage(values)
  const energy = result.energyRecharge[characterKey]
  let rolls = 0
  let used = 0
  for (const [key, count] of Object.entries(held) as [SubstatKey, number][]) {
    if (!count) continue
    const roll = kqmBuildRollValue(build, key)
    const without = damage({
      ...values,
      [key]: (values[key] ?? 0) - count * roll,
    })
    if (base - without > ROLL_TOLERANCE * base) {
      rolls += count
      used++
    } else if (key === 'enerRech_' && energy) {
      // (whole rolls beyond the requirement are filler)
      const spare = Math.floor(
        (energy.value - energy.minimum) / (roll * 100) + ROLL_TOLERANCE
      )
      const needed = Math.min(count, Math.max(0, count - spare))
      rolls += needed
      if (needed) used++
    }
  }
  return { rolls, asked: standardRolls(standard, used) }
}

/** KQM Standards' builds have no pieces: all their rolls; a tier's without: none that do anything */
const untieredRolls = (build: KqmBuild, standard: KqmStandard) =>
  standard === 'kqms' ? kqmBuildRollTotals(build) : undefined

/** A run's result as the team's row; undefined when it gives no damage per second */
export function rowOf(
  database: ArtCharDatabase,
  team: CandidateTeam,
  gender: GenderKey,
  standard: KqmStandard,
  result: KqmResult,
  row: Pick<
    BestTeamRow,
    'members' | 'rotation' | 'stage' | 'current' | 'mode' | 'weapons'
  >
): BestTeamRow | undefined {
  const seconds = result.played?.rotationTime
  const { total } = result.after
  if (!seconds || !Number.isFinite(total / seconds)) return undefined
  return {
    ...row,
    dps: total / seconds,
    total,
    seconds,
    timing: team.timing,
    ...(team.skipped && { skipped: team.skipped }),
    sources: Object.fromEntries(
      row.members.map((k): [CharacterKey, RowSource] => {
        const source = team.sources[k]!
        return [
          k,
          source.kind === 'own'
            ? {
                kind: 'own',
                from: source.from,
                ...(team.switchesFrom[k] !== undefined && {
                  team: team.switchesFrom[k],
                }),
              }
            : {
                // (none is left to be built)
                kind: 'tc',
                ...tcRolls(database, team, gender, standard, result, k),
              },
        ]
      })
    ),
    gear: gearOf(team.sources),
    erShort: row.members.filter((k) => result.after.unmet[k]?.length),
    overCap: row.members.filter((k) => mayLoseAttacks(result, k)),
    standard,
    result,
  }
}
