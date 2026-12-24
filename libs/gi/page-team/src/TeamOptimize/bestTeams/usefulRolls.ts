/** juanlab: how many useful substat rolls the main's real build has, for the TC builds to match */
import {
  evaluateTeamRotation,
  teamOptCurrentSettings,
} from '@genshin-optimizer/engine/optimizers/team'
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
import { artifactBenchmarks } from '../../CharacterDisplay/Tabs/TabOverview/artifactBenchmarkRolls'

export interface MainRolls {
  /** Rounded and clamped to 10-45: the number every TC build gets with "Come il main" */
  rolls: number
  /** Before clamping */
  raw: number
  clamped: boolean
  useful: SubstatKey[]
}

/** A roll's value as bonus stats and artifacts hold it (percent stats in percent) */
const rollValue = (key: SubstatKey) =>
  KQM_SUBSTAT_ROLLS[key] * (key.endsWith('_') ? 100 : 1)

/** The substats one more roll of which raises the main's own damage in the team's rotation */
export function usefulSubstats(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  teamOpt: TeamOpt,
  main: CharacterKey
): SubstatKey[] {
  const settings = teamOptCurrentSettings(database, teamId, teamOpt)
  const damage = (key?: SubstatKey) =>
    evaluateTeamRotation(database, teamId, gender, {
      ...settings,
      ...(key && {
        bonusStats: {
          ...settings.bonusStats,
          [main]: {
            ...settings.bonusStats?.[main],
            [key]: (settings.bonusStats?.[main]?.[key] ?? 0) + rollValue(key),
          },
        },
      }),
    })?.members[main] ?? 0
  const base = damage()
  // Energy Recharge counts by what the rotation needs, not by damage (`mainUsefulRolls`)
  return allSubstatKeys.filter(
    (key) => key !== 'enerRech_' && damage(key) - base > 1e-9 * base
  )
}

export function mainUsefulRolls(
  artifacts: Record<ArtifactSlotKey, ICachedArtifact | undefined>,
  useful: readonly SubstatKey[],
  /** Total ER the main has and needs, in percent; absent (no written rotation): all ER rolls count */
  recharge?: { value: number; required: number }
): MainRolls {
  const rollsOf = (keys: readonly SubstatKey[]) =>
    artifactBenchmarks(artifacts, new Set(keys)).rolls
  const erRolls = rollsOf(['enerRech_'])
  // (the requirement less the ER the main has without its substats, in rolls)
  const needed = recharge
    ? (recharge.required - recharge.value) / rollValue('enerRech_') + erRolls
    : erRolls
  const raw =
    rollsOf(useful.filter((key) => key !== 'enerRech_')) +
    Math.min(erRolls, Math.max(0, needed))
  const rounded = Math.round(raw)
  const rolls = Math.min(
    kqmCustomRollRange.max,
    Math.max(kqmCustomRollRange.min, rounded)
  )
  return { rolls, raw, clamped: rolls !== rounded, useful: [...useful] }
}
