// juanlab: three teams for Stygian Onslaught, a boss's time and the label of one that is only HP ÷ DPS
import type { StygianBoss } from '@genshin-optimizer/engine/fight'
import { Box, Tooltip, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { focusSx, numSx, tokens, type } from '../../ui'
import { Mark } from '../RowMarks'
import { hpOverDps } from './season'
import { overBy, timeText } from './timeText'

/** A label in words, with its explanation: the Tab key and a tap reach that too */
export function ExplainedTag({ label, tip }: { label: string; tip: string }) {
  return (
    <Tooltip
      arrow
      describeChild
      enterTouchDelay={0}
      leaveTouchDelay={6000}
      title={tip}
    >
      <Box
        component="span"
        tabIndex={0}
        sx={{
          ...focusSx,
          display: 'inline-flex',
          flexShrink: 0,
          whiteSpace: 'nowrap',
          borderRadius: tokens.radius.control,
          cursor: 'help',
        }}
      >
        <Mark tone="current">{label}</Mark>
      </Box>
    </Tooltip>
  )
}

/**
 * Beside a boss or a time: its mechanics are not simulated (for a total: at least one boss's).
 * Nothing when all are
 */
export function HpOverDpsTag({ bossIds }: { bossIds: readonly number[] }) {
  const { t } = useTranslation('juanlab')
  if (!bossIds.some(hpOverDps)) return null
  return (
    <ExplainedTag
      label={t('bestTeams.stygian.hpOverDps')}
      tip={t('bestTeams.stygian.hpOverDpsTip')}
    />
  )
}

/** A time against a boss: `HP ÷ DPS` beside it when it is only that, and whether it is soon enough */
export function BossTime({
  boss,
  seconds,
  dense,
  sx,
}: {
  boss: StygianBoss
  seconds: number | undefined
  dense?: boolean
  sx?: object
}) {
  const { t } = useTranslation('juanlab')
  const text = timeText(seconds)
  const over = overBy(seconds ?? 0)
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        // (on a wide screen the times end the lines, in a column)
        flexDirection: { xs: 'row', sm: 'row-reverse' },
        alignItems: 'center',
        columnGap: 1,
        rowGap: 0.25,
        ...numSx,
        ...sx,
      }}
    >
      <Typography
        component="span"
        sx={{ ...type.stat, ...(dense && { fontSize: 15 }) }}
      >
        {text}
      </Typography>
      <HpOverDpsTag bossIds={[boss.id]} />
      {text !== '—' && (
        <Typography
          component="span"
          sx={{ ...type.label, ...(over && { color: 'warning.main' }) }}
        >
          {over
            ? t('bestTeams.stygian.over', { n: over })
            : t('bestTeams.stygian.within')}
        </Typography>
      )}
    </Box>
  )
}
