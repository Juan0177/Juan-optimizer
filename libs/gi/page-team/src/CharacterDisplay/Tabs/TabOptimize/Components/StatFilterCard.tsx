import type { StatFilters } from '@genshin-optimizer/gi/db'
import {
  TeamCharacterContext,
  useDatabase,
  useOptConfig,
} from '@genshin-optimizer/gi/db-ui'
import { Box, Typography } from '@mui/material'
import { useCallback, useContext, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useRotationTarget } from '../../../RotationTarget'
import { loadoutDynValues, valuesAt } from '../../../rotationTargetNodes'
import OptimizationTargetEditorList from './OptimizationTargetEditorList'
import { SettingsCard } from './SettingsCard'

export default function StatFilterCard({
  disabled = false,
}: {
  disabled?: boolean
}) {
  const { t } = useTranslation('page_character_optimize')
  const {
    teamChar: { optConfigId },
  } = useContext(TeamCharacterContext)
  const { statFilters } = useOptConfig(optConfigId)!
  const database = useDatabase()
  const setStatFilters = useCallback(
    (statFilters: StatFilters) =>
      database.optConfigs.set(optConfigId, { statFilters }),
    [database, optConfigId]
  )

  return (
    <SettingsCard
      title={t('constraintFilter.title')}
      info={<Typography>{t('constraintFilter.tooltip')}</Typography>}
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        <RotationEnergyNote statFilters={statFilters} />
        <OptimizationTargetEditorList
          statFilters={statFilters}
          setStatFilters={setStatFilters}
          disabled={disabled}
        />
      </Box>
    </SettingsCard>
  )
}

const ER_PATH = JSON.stringify(['basic', 'enerRech_'])

/**
 * With the team's rotation as the target, the Energy Recharge it needs is Team optimize's (its
 * ER calculator, the team's energy weapons): said when it is not the member's own
 */
function RotationEnergyNote({ statFilters }: { statFilters: StatFilters }) {
  const { t } = useTranslation('page_character_optimize')
  const database = useDatabase()
  const { loadoutDatum } = useContext(TeamCharacterContext)
  const rotation = useRotationTarget()
  const erRequirement = rotation?.target?.constraints.find(
    ({ path }) => JSON.stringify(path) === ER_PATH
  )
  // (the build worn: whether it meets it)
  const erNow = useMemo(
    () =>
      erRequirement &&
      valuesAt(
        [erRequirement.value],
        loadoutDynValues(database, loadoutDatum)
      )[0],
    [erRequirement, database, loadoutDatum]
  )
  if (!rotation?.scope || !rotation.target) return null
  // (100% or less: every build has it, no minimum)
  const rotationEr =
    erRequirement && erRequirement.min > 1 + 1e-9
      ? erRequirement.min
      : undefined
  const ownEr = Math.max(
    ...(statFilters[ER_PATH] ?? [])
      .filter((f) => !f.disabled)
      .map((f) => f.value / 100),
    Number.NEGATIVE_INFINITY
  )
  const same =
    rotationEr === undefined
      ? !Number.isFinite(ownEr)
      : Math.abs(rotationEr - ownEr) < 1e-6
  if (same) return null
  return (
    <Typography variant="caption" color="text.secondary">
      {rotationEr === undefined
        ? t(
            'rotationTarget.noErNeeded',
            'With the team rotation as the target, Team optimize’s requirements apply: no Energy Recharge minimum for this rotation.'
          )
        : t('rotationTarget.erNeeded', {
            defaultValue:
              'With the team rotation as the target, Team optimize’s requirements apply: {{er}}% Energy Recharge for this rotation ({{now}}% now).',
            er: Math.round(rotationEr * 1000) / 10,
            now: Math.round((erNow ?? 0) * 1000) / 10,
          })}
    </Typography>
  )
}
