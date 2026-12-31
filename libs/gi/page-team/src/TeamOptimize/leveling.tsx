import type {
  EvaluationSettings,
  TeamOptResult,
} from '@genshin-optimizer/engine/optimizers/team'
import { previewEvaluation } from '@genshin-optimizer/engine/optimizers/team'
import type { TeamDataOverrides } from '@genshin-optimizer/engine/team'
import {
  teamOptMembers,
  withAttackStates,
} from '@genshin-optimizer/engine/team'
import { artMaxLevel } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import KeyboardDoubleArrowUpRoundedIcon from '@mui/icons-material/KeyboardDoubleArrowUpRounded'
import { Box } from '@mui/material'
import { startTransition, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatRateFull } from './format'
import { numSx, tokens, type } from './ui'

/** The artifacts of a result its DPS counts as leveled (`TeamOpt.assumeMaxMain`), and that are not */
export function artifactsToLevel(
  database: ArtCharDatabase,
  { builds }: Pick<TeamOptResult, 'builds'>,
  { assumeMaxMain }: Pick<TeamOpt, 'assumeMaxMain'>
): string[] {
  if (!assumeMaxMain) return []
  return Object.values(builds)
    .flatMap((build) => Object.values(build ?? {}))
    .filter((id): id is string => {
      const art = id ? database.arts.get(id) : undefined
      return !!art && art.level < artMaxLevel[art.rarity]
    })
}

/** Whether a run counts artifacts the members have on now as leveled: the DPS it starts from is another than the team's */
export const isWornToLevel = (
  database: ArtCharDatabase,
  teamId: string,
  teamOpt: Pick<TeamOpt, 'assumeMaxMain'>
) =>
  artifactsToLevel(
    database,
    {
      builds: Object.fromEntries(
        teamOptMembers(database, teamId).map((m) => [
          m.characterKey,
          m.artifactIds,
        ])
      ),
    },
    teamOpt
  ).length > 0

/** What a result still needs: how many artifacts to level, and its damage until then */
export interface Leveling {
  count: number
  total?: number
}

/** `Leveling` of the result shown (none: its artifacts are leveled, or count as they are) */
export function useLeveling(
  teamId: string,
  result: TeamOptResult,
  teamOpt: TeamOpt,
  /** Its builds and buffs */
  overrides: TeamDataOverrides | undefined
): Leveling | undefined {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const count = artifactsToLevel(database, result, teamOpt).length
  const { attacks, onField } = teamOpt
  const { attackStates } = result
  const settings = useMemo<EvaluationSettings | undefined>(
    () =>
      count && overrides
        ? ({
            ...overrides,
            attacks: withAttackStates(attacks, attackStates),
            mainStatAssumptionLevel: 0,
            onField,
          } as EvaluationSettings)
        : undefined,
    [count, overrides, attacks, attackStates, onField]
  )
  const [found, setFound] = useState<{
    of: EvaluationSettings
    total?: number
  }>()
  useEffect(() => {
    if (!settings) return undefined
    let cancelled = false
    void previewEvaluation(database, teamId, gender, settings, () => cancelled)
      .catch(() => undefined)
      .then((evaluation) => {
        if (!cancelled)
          startTransition(() =>
            setFound({ of: settings, total: evaluation?.total })
          )
      })
    return () => {
      cancelled = true
    }
  }, [settings, database, teamId, gender])
  const total = found?.of === settings ? found?.total : undefined
  return useMemo(() => (count ? { count, total } : undefined), [count, total])
}

/** Under a result's DPS: that it takes leveling, and the DPS until then */
export function LevelingNote({
  leveling: { count, total },
  rotationTime,
}: {
  leveling: Leveling
  rotationTime: number | undefined
}) {
  const { t } = useTranslation('page_team')
  return (
    <Box
      data-leveling
      sx={{
        ...type.label,
        ...numSx,
        mt: 1,
        display: 'flex',
        alignItems: 'flex-start',
        gap: 0.5,
        color: 'text.primary',
        '& > svg': { fontSize: 16, color: tokens.gold, ml: -0.25, mt: 0.125 },
      }}
    >
      <KeyboardDoubleArrowUpRoundedIcon />
      <span>
        <Box component="span" sx={{ display: 'inline-block' }}>
          {t('teamOpt.result.toLevel', {
            defaultValue: 'Artifacts to level for this DPS: {{count}}',
            count,
          })}
        </Box>
        {total !== undefined && (
          <>
            <Box component="span" aria-hidden sx={{ opacity: 0.5, mx: 0.75 }}>
              ·
            </Box>
            <Box component="span" sx={{ display: 'inline-block' }}>
              {t('teamOpt.result.untilLeveled', {
                defaultValue: 'As they are now: {{dps}} DPS',
                dps: formatRateFull(total, rotationTime),
              })}
            </Box>
          </>
        )}
      </span>
    </Box>
  )
}
