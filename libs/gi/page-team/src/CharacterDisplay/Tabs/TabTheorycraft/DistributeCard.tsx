import { NumberInputLazy } from '@genshin-optimizer/common/ui'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import CalculateIcon from '@mui/icons-material/Calculate'
import CloseIcon from '@mui/icons-material/Close'
import {
  Alert,
  Box,
  Button,
  InputAdornment,
  LinearProgress,
  Tooltip,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { numSx, type } from '../../../TeamOptimize/ui'
import { SettingsCard } from '../TabOptimize/Components/SettingsCard'
import { fieldSx } from './fieldSx'
import { ScalesWith } from './ScalesWith'
import type { SolveStatus } from './solveStatus'

/**
 * The theorycraft solver: the best way to spend some extra substat rolls on this build (within
 * the constraints and each substat's roll limit), applied to the build when it finishes.
 */
export function DistributeCard({
  target,
  distributedSubstats,
  setDistributedSubstats,
  maxTotalRolls,
  usedRolls,
  hasTarget,
  solving,
  onDistribute,
  onCancel,
  minSubLines,
  minOtherRolls,
  status,
  noDistribution,
}: {
  /** Picks what the rolls are spent for */
  target: ReactNode
  distributedSubstats: number
  setDistributedSubstats: (n: number) => void
  maxTotalRolls: number
  /** Rolls the substats amount to already (in the build's roll size) */
  usedRolls: number
  hasTarget: boolean
  solving: boolean
  onDistribute: () => void
  onCancel: () => void
  minSubLines: number
  minOtherRolls: number
  status: SolveStatus
  /** The last run found no distribution that meets the stat filters */
  noDistribution: boolean
}) {
  const { t } = useTranslation('page_character')
  const canDistribute =
    hasTarget && !!distributedSubstats && distributedSubstats <= maxTotalRolls
  return (
    <SettingsCard
      title={t('tabTheorycraft.distTitle', 'Best roll distribution')}
      info={
        <Typography>
          {t(
            'tabTheorycraft.distInfo',
            'Finds the best way to spend extra substat rolls on this build for the optimization target, within the constraints and how many rolls each substat can take, then adds them to the substats.'
          )}
        </Typography>
      }
    >
      {target}
      <Box
        sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}
      >
        <NumberInputLazy
          value={distributedSubstats}
          disabled={!hasTarget || solving}
          onChange={setDistributedSubstats}
          size="small"
          sx={[fieldSx, { width: 132 }]}
          inputProps={{
            min: 0,
            'aria-label': t('tabTheorycraft.distRolls', 'extra rolls'),
          }}
          InputProps={{
            endAdornment: (
              <InputAdornment position="end" sx={{ pl: 0.5 }}>
                {t('tabTheorycraft.distRolls', 'extra rolls')}
              </InputAdornment>
            ),
          }}
        />
        {!solving ? (
          <Button
            size="small"
            onClick={onDistribute}
            disabled={!canDistribute}
            startIcon={<CalculateIcon />}
            // the main action of the tab, once there is something to distribute
            sx={canDistribute ? giCtaSx : undefined}
          >
            {t('tabTheorycraft.distribute')}
          </Button>
        ) : (
          <Button
            size="small"
            onClick={onCancel}
            color="error"
            startIcon={<CloseIcon />}
          >
            {t('tabTheorycraft.cancel', 'Cancel')}
          </Button>
        )}
        <Typography variant="caption" color="text.secondary">
          {t('tabTheorycraft.distUsed', {
            defaultValue:
              'About {{used}} of the {{max}} rolls these artifacts hold are used',
            used: Math.round(usedRolls),
            max: maxTotalRolls,
          })}
        </Typography>
      </Box>
      {minOtherRolls > 0 && (
        <Alert severity="warning">
          <Trans
            t={t}
            i18nKey="tabTheorycraft.feasibilityAlert"
            values={{ minSubLines, minOtherRolls }}
          >
            The current substat distribution requires at least{' '}
            <strong>{{ minSubLines } as never}</strong> lines of substats. Need
            to assign <strong>{{ minOtherRolls } as never}</strong> rolls to
            other substats for this solution to be feasible.
          </Trans>
        </Alert>
      )}
      <ScalesWith />
      {noDistribution && (
        <Tooltip title={t('tabTheorycraft.noDistributionTip')} placement="top">
          <Alert severity="warning">
            {t('tabTheorycraft.noDistributionAlert')}
          </Alert>
        </Tooltip>
      )}
      <DistributeStatus status={status} />
    </SettingsCard>
  )
}

/** How far the search is; once done, how much it tried */
function DistributeStatus({
  status: { type: state, tested, skipped, total, startTime, finishTime },
}: {
  status: SolveStatus
}) {
  const { t } = useTranslation('page_character')
  const active = state === 'active'
  if (!active && !tested) return null
  const known = Number.isFinite(total) && total > 0
  return (
    <Box>
      {active && (
        <LinearProgress
          variant={known ? 'determinate' : 'indeterminate'}
          value={known ? Math.min(100, (100 * (tested + skipped)) / total) : 0}
          sx={{ height: 4, borderRadius: 2, mb: 0.75 }}
        />
      )}
      <Typography role="status" sx={{ ...type.label, ...numSx }}>
        {active
          ? t('tabTheorycraft.trying', 'Trying distributions…')
          : t('tabTheorycraft.tried', {
              defaultValue: '{{tried}} distributions tried in {{seconds}} s',
              tried: tested.toLocaleString('en-US'),
              seconds: (((finishTime ?? 0) - (startTime ?? 0)) / 1000).toFixed(
                1
              ),
            })}
      </Typography>
    </Box>
  )
}
