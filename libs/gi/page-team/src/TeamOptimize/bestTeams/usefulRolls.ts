/** juanlab: how many useful substat rolls the main's real build has, for the TC builds to match */
import {
  evaluateTeamRotation,
  teamOptCurrentSettings,
} from '@genshin-optimizer/engine/optimizers/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type {
  ArtifactSlotKey,
  CharacterKey,
  GenderKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import {
  allSubstatKeys,
  kqmCustomRollRange,
} from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedArtifact,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import { KQM_SUBSTAT_ROLLS } from '@genshin-optimizer/gi/solver'
import { artifactBenchmarks } from './artifactRolls'

export interface MainRolls {
  /** Rounded and clamped to 10-45: the number every TC build gets with "Come il main" */
  rolls: number
  /** Before clamping */
  raw: number
  clamped: boolean
  useful: SubstatKey[]
}

/** The substats of a TC build, all its pieces' together */
export const tcSubstats = (
  database: ArtCharDatabase,
  buildTcId: string
): ICachedArtifact['substats'] =>
  allSubstatKeys.flatMap((key) => {
    const value = database.buildTcs.get(buildTcId)?.artifact.substats.stats[key]
    return value
      ? [
          {
            key,
            value,
            accurateValue: value,
          } as ICachedArtifact['substats'][number],
        ]
      : []
  })

/** A roll's value as bonus stats and artifacts hold it (percent stats in percent) */
const rollValue = (key: SubstatKey) =>
  KQM_SUBSTAT_ROLLS[key] * (key.endsWith('_') ? 100 : 1)

/**
 * The substats that count for the main's own damage in the team's rotation: one more roll raises
 * it, or taking away what the main's pieces hold of it lowers it (a capped stat: all its rolls
 * then count, overcap included, as the character sheet does). `undefined` when the main deals no
 * damage there: nothing to tell by.
 */
export function usefulSubstats(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  teamOpt: TeamOpt,
  main: CharacterKey
): SubstatKey[] | undefined {
  const settings = teamOptCurrentSettings(database, teamId, teamOpt)
  const damage = (key?: SubstatKey, amount = 0) =>
    evaluateTeamRotation(database, teamId, gender, {
      ...settings,
      ...(key && {
        bonusStats: {
          ...settings.bonusStats,
          [main]: {
            ...settings.bonusStats?.[main],
            [key]: (settings.bonusStats?.[main]?.[key] ?? 0) + amount,
          },
        },
      }),
    })?.members[main]
  const base = damage()
  if (base === undefined || !(base > 0)) return undefined
  const member = teamOptMembers(database, teamId).find(
    (m) => m.characterKey === main
  )
  const pieces = member?.isTc
    ? tcSubstats(database, member.loadoutDatum.buildTcId)
    : Object.values(member?.artifactIds ?? {}).flatMap(
        (id) => database.arts.get(id)?.substats ?? []
      )
  const differs = (more: number, less: number) => more - less > 1e-9 * base
  // Energy Recharge counts by what the rotation needs, not by damage (`mainUsefulRolls`)
  return allSubstatKeys.filter((key) => {
    if (key === 'enerRech_') return false
    if (differs(damage(key, rollValue(key))!, base)) return true
    const held = pieces.reduce(
      (sum, sub) => sum + (sub.key === key ? sub.accurateValue : 0),
      0
    )
    return held > 0 && differs(base, damage(key, -held)!)
  })
}

export function mainUsefulRolls(
  artifacts: Record<ArtifactSlotKey, ICachedArtifact | undefined>,
  useful: readonly SubstatKey[],
  /** Total ER the main has and needs, in percent; absent (no written rotation): all ER rolls count */
  recharge?: { value: number; required: number }
): MainRolls {
  const byDamage = useful.filter((key) => key !== 'enerRech_')
  const rollsOf = (keys: readonly SubstatKey[]) =>
    artifactBenchmarks(artifacts, new Set(keys)).rolls
  const erRolls = rollsOf(['enerRech_'])
  // (the requirement less the ER the main has without its substats, in rolls)
  const needed = recharge
    ? (recharge.required - recharge.value) / rollValue('enerRech_') + erRolls
    : erRolls
  const raw = rollsOf(byDamage) + Math.min(erRolls, Math.max(0, needed))
  const rounded = Math.round(raw)
  const rolls = Math.min(
    kqmCustomRollRange.max,
    Math.max(kqmCustomRollRange.min, rounded)
  )
  return { rolls, raw, clamped: rolls !== rounded, useful: byDamage }
}
