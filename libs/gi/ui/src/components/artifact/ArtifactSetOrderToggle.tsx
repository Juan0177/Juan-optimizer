import { SolidToggleButtonGroup } from '@genshin-optimizer/common/ui'
import type { PaperProps } from '@mui/material'
import { Box, Paper, ToggleButton } from '@mui/material'
import { useTranslation } from 'react-i18next'
import {
  type ArtifactSetOrder,
  setArtifactSetOrder,
  useArtifactSetOrder,
} from './artifactSortByRarityAndName'

/** The list of a set picker, with the order of the sets on top of it */
export function SetPickerPaper({ children, ...props }: PaperProps) {
  return (
    <Paper {...props}>
      {/* (a press here would take the focus from the search and close the list) */}
      <Box
        onMouseDown={(e) => e.preventDefault()}
        sx={{ p: 1, borderBottom: 1, borderColor: 'divider' }}
      >
        <ArtifactSetOrderToggle />
      </Box>
      {children}
    </Paper>
  )
}

/** Orders the artifact set pickers by name or the newest set first (kept for next time) */
function ArtifactSetOrderToggle() {
  const { t } = useTranslation('artifact')
  const order = useArtifactSetOrder()
  return (
    <SolidToggleButtonGroup
      quiet
      size="small"
      exclusive
      value={order}
      onChange={(_, next: ArtifactSetOrder | null) =>
        next && setArtifactSetOrder(next)
      }
      aria-label={t('setOrder.label', 'Order the sets')}
    >
      <ToggleButton value="name">{t('setOrder.name', 'A–Z')}</ToggleButton>
      <ToggleButton value="release">
        {t('setOrder.release', 'Newest first')}
      </ToggleButton>
    </SolidToggleButtonGroup>
  )
}
