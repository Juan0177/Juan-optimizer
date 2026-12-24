import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import { Box, Skeleton } from '@mui/material'
import { Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { hairline, Panel } from '../../../../TeamOptimize/ui'
import { ArtifactMainLevelSlot } from './ArtifactMainLevelSlot'
import { ArtifactSetsEditor } from './ArtifactSetsEditor'

/** The build's five main stats and its sets */
export function ArtifactMainStatAndSetEditor({
  disabled = false,
}: {
  disabled?: boolean
}) {
  const { t } = useTranslation('page_team')
  return (
    <Panel title={t('tc.artifacts', 'Artifacts')}>
      {allArtifactSlotKeys.map((s) => (
        <ArtifactMainLevelSlot key={s} slotKey={s} disabled={disabled} />
      ))}
      <Box sx={{ mt: 1.25, pt: 1.5, borderTop: hairline }}>
        <Suspense
          fallback={
            <Skeleton variant="rectangular" width="100%" height={100} />
          }
        >
          <ArtifactSetsEditor disabled={disabled} />
        </Suspense>
      </Box>
    </Panel>
  )
}
