import type { TeamOptResult } from '@genshin-optimizer/engine/optimizers/team'
import type {
  ArtifactSlotKey,
  CharacterKey,
} from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { Box, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { memberName } from './ui'

/** Reuse the usual item details for both sides of an equipment change. */
export function EquipmentComparison({
  savedBuild,
  outgoing,
  equipped,
  optimized,
}: {
  savedBuild: boolean
  outgoing?: {
    id: string
    slotKey: ArtifactSlotKey
    builds: TeamOptResult['builds']
  }
  equipped: ReactNode
  optimized: ReactNode
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const recipient =
    outgoing &&
    (Object.keys(outgoing.builds) as CharacterKey[]).find(
      (key) => outgoing.builds[key]?.[outgoing.slotKey] === outgoing.id
    )
  const columns = [
    [
      savedBuild
        ? t('teamOpt.result.currentBuild', 'Current build')
        : t('teamOpt.result.equippedShort', 'Equipped'),
      equipped,
    ],
    [t('teamOpt.result.optimized', 'Optimized'), optimized],
  ] as const
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
        gap: { xs: 1, sm: 2 },
        p: 0.5,
      }}
    >
      {columns.map(([name, item], index) => (
        <Box key={name} sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
          <Typography
            variant="caption"
            sx={{ fontWeight: 650, color: 'text.secondary' }}
          >
            {name}
          </Typography>
          {item ?? (
            <Typography variant="body2" color="text.secondary">
              {t('teamOpt.result.emptySlot', 'Empty slot')}
            </Typography>
          )}
          {index === 0 && outgoing && (
            <Typography
              variant="caption"
              color="text.secondary"
              noWrap
              component="div"
            >
              {recipient
                ? t('teamOpt.result.goesTo', {
                    defaultValue: 'Goes to {{name}}',
                    name: memberName(t, recipient, gender),
                  })
                : t('teamOpt.result.unusedArtifact', 'Not used in this team')}
            </Typography>
          )}
        </Box>
      ))}
    </Box>
  )
}

export const comparisonTooltipProps = {
  // (gone at once on leaving a piece: moving fast between pieces left the last one's wide box
  // fading out over the next)
  transition: { timeout: { enter: 150, exit: 0 } },
  tooltip: {
    // BootstrapTooltip caps its surface at 500px. Set the comparison width on that surface.
    style: {
      boxSizing: 'border-box',
      width: 'min(688px, calc(100vw - 40px))',
      maxWidth: 'none',
    } as const,
  },
}
