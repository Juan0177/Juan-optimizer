import { SolidToggleButtonGroup } from '@genshin-optimizer/common/ui'
import { ToggleButton } from '@mui/material'
import { useTranslation } from 'react-i18next'
import {
  type ArtifactSetOrder,
  setArtifactSetOrder,
  useArtifactSetOrder,
} from './artifactSortByRarityAndName'

/** Orders the artifact set pickers by name or the newest set first (kept for next time) */
export function ArtifactSetOrderToggle() {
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
