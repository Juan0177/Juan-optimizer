// juanlab: three teams for Stygian Onslaught, the results in the dialog's foot, always in sight: their total and Save
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded'
import { Box, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { numSx, type } from '../../ui'
import { Mark } from '../RowMarks'
import { HpOverDpsTag } from './HpOverDpsTag'
import type { useSave } from './saveAll'
import { SaveAll } from './saveAll'
import { Certainty } from './TrioResults'
import { totalText } from './timeText'
import type { TrioRow } from './types'

/** Once the search has ended, with a team at least */
export function TrioFoot({
  rows,
  total,
  stale = false,
  changed = false,
  saving,
}: {
  rows: readonly TrioRow[]
  /** Undefined: a boss has none. (What is shown is the sum of the times as the rows show them) */
  total: number | undefined
  /** Made with another choice than the one shown now, or from data changed since */
  stale?: boolean
  /** The builds the teams were made from are no longer the same */
  changed?: boolean
  /** Without it there is no Save */
  saving?: ReturnType<typeof useSave>
}) {
  const { t } = useTranslation('juanlab')
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 1.5,
        rowGap: 0.5,
      }}
    >
      <Total rows={rows} total={total} />
      {/* (Save says it with its reason, when that is why it is off) */}
      {stale && !(changed && saving && saving.state !== 'saved') && (
        <Mark tone="warning" icon={<ReplayRoundedIcon />}>
          {t('bestTeams.stale')}
        </Mark>
      )}
      {saving && (
        <SaveAll
          teams={rows.filter((r) => r.row)}
          changed={changed}
          saving={saving}
        />
      )}
    </Box>
  )
}

/** The sum of the times, when every boss has one: labelled as the least certain of them */
function Total({
  rows,
  total,
}: {
  rows: readonly TrioRow[]
  total: number | undefined
}) {
  const { t } = useTranslation('juanlab')
  const text = totalText(rows.map((r) => (r.row ? r.seconds : undefined)))
  if (total === undefined || text === '—') return null
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 1,
        rowGap: 0.5,
        ...numSx,
      }}
    >
      <Typography component="span" sx={type.label}>
        {t('bestTeams.stygian.total')}
      </Typography>
      <Typography component="span" sx={{ ...type.stat, color: 'text.primary' }}>
        {text}
      </Typography>
      <HpOverDpsTag bossIds={rows.map((r) => r.boss.id)} />
      {rows.some((r) => !r.settled) && <Certainty settled={false} />}
    </Box>
  )
}
