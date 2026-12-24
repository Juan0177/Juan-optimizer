import { HitModeToggle, ReactionToggle } from '@genshin-optimizer/gi/ui'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import type { Theme } from '@mui/material'
import { alpha, Box, Button, Typography, useMediaQuery } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { numSx, type } from '../../../../TeamOptimize/ui'
import CompareBtn from '../../../CompareBtn'
import ScalesWith from '../ScalesWith'
import { SettingsCard } from './SettingsCard'

/**
 * Above the generated builds: how many and when, Clear, how damage is shown (hit mode, reaction),
 * what to compare against, and the stats the target scales with.
 */
export function BuildsHeader({
  count,
  buildDate,
  earlierRun = false,
  canClear,
  onClear,
}: {
  count: number
  /** 0 or missing when there is no generated list */
  buildDate?: number
  /** The latest run found no build: the builds are an earlier run's */
  earlierRun?: boolean
  canClear: boolean
  onClear: () => void
}) {
  const { t } = useTranslation('page_character_optimize')
  const summary = count
    ? [
        earlierRun
          ? t('settings.earlierBuildCount', {
              count,
              defaultValue_one: '{{count}} build from an earlier run',
              defaultValue_other: '{{count}} builds from an earlier run',
            })
          : t('settings.buildCount', { count }),
        buildDate &&
          t('settings.generatedAt', {
            date: new Date(buildDate).toLocaleString(),
          }),
      ]
        .filter(Boolean)
        .join(' · ')
    : buildDate
      ? t('settings.noneFound', 'No build meets your constraints')
      : t('settings.noBuilds')
  // (on phones on a line of its own, so Clear stays beside the title)
  const phone = useMediaQuery<Theme>((theme) => theme.breakpoints.down('sm'))
  return (
    <SettingsCard
      title={t('settings.builds')}
      summary={phone ? undefined : summary}
      action={
        <Button
          size="small"
          variant="text"
          color="inherit"
          startIcon={<DeleteOutlineIcon />}
          disabled={!canClear}
          onClick={onClear}
          sx={{
            color: 'text.secondary',
            '&:hover': {
              color: 'error.main',
              bgcolor: (theme) => alpha(theme.palette.error.main, 0.08),
            },
          }}
        >
          {t('settings.clearBuilds')}
        </Button>
      }
    >
      {phone && !!summary && (
        <Typography sx={{ ...type.label, ...numSx }}>{summary}</Typography>
      )}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 1.5,
        }}
      >
        <HitModeToggle size="small" />
        <ReactionToggle size="small" />
        <Box sx={{ flexGrow: 1 }} />
        <CompareBtn />
      </Box>
      <ScalesWith />
    </SettingsCard>
  )
}
