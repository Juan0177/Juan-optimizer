import SearchRoundedIcon from '@mui/icons-material/SearchRounded'
import { Button } from '@mui/material'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from './EmptyState'

/** Where a list would be when its search or filters match nothing: the way out of them */
export function NoMatches({
  title,
  onClear,
}: {
  title: ReactNode
  onClear: () => void
}) {
  const { t } = useTranslation('ui')
  return (
    <EmptyState
      icon={<SearchRoundedIcon />}
      title={title}
      description={t(
        'noMatches.description',
        'Try another name, or clear the filters.'
      )}
      actions={
        <Button onClick={onClear}>
          {t('noMatches.clear', 'Clear filters')}
        </Button>
      }
    />
  )
}
