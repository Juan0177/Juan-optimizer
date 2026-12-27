// juanlab: la scelta tra l'immagine normale e quella Dettagliata (le statistiche di ogni membro),
// nelle finestre delle immagini da condividere della squadra e delle varianti
import { Box } from '@mui/material'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  type KqmCardView,
  readKqmCardView,
  writeKqmCardView,
} from './kqmTeamCard'
import { Segmented } from './ui'

/** La vista scelta l'ultima volta in questo browser, e come cambiarla (ricordandola) */
export function useKqmCardView() {
  const [view, setView] = useState<KqmCardView>(readKqmCardView)
  return [
    view,
    (next: KqmCardView) => {
      setView(next)
      writeKqmCardView(next)
    },
  ] as const
}

/** Normale / Dettagliata */
export function KqmCardViewPicker({
  value,
  onChange,
}: {
  value: KqmCardView
  onChange: (view: KqmCardView) => void
}) {
  const { t } = useTranslation('page_team')
  return (
    <Box sx={{ mb: 1 }}>
      <Segmented<KqmCardView>
        size="small"
        value={value}
        aria-label={t('teamOpt.card.view.label', 'Card view')}
        options={[
          { value: 'normal', label: t('teamOpt.card.view.normal', 'Normal') },
          {
            value: 'detailed',
            label: t('teamOpt.card.view.detailed', 'Detailed'),
          },
        ]}
        onChange={onChange}
      />
    </Box>
  )
}
