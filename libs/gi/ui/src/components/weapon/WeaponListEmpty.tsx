import { AnvilIcon } from '@genshin-optimizer/common/svgicons'
import { EmptyState } from '@genshin-optimizer/common/ui'
import AddIcon from '@mui/icons-material/Add'
import SearchIcon from '@mui/icons-material/Search'
import UploadIcon from '@mui/icons-material/Upload'
import { Button } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'
import { EnkaImportButton } from '../database/EnkaImport'

/**
 * The Weapons page with no card to show: how to fill an empty inventory, or a way out of filters
 * that match nothing (`total`: the weapons in the inventory)
 */
export function WeaponListEmpty({
  total,
  onAdd,
  onClearFilters,
}: {
  total: number
  onAdd: () => void
  onClearFilters: () => void
}) {
  const { t } = useTranslation('page_weapon')
  if (total)
    return (
      <EmptyState
        icon={<SearchIcon />}
        title={t('empty.noMatches', 'No matching weapons')}
        description={t(
          'empty.noMatchesDesc',
          'Try a different name or clear the filters.'
        )}
        actions={
          <Button onClick={onClearFilters}>
            {t('empty.clear', 'Clear filters')}
          </Button>
        }
      />
    )
  return (
    <EmptyState
      icon={<AnvilIcon />}
      title={t('empty.title', 'No weapons yet')}
      description={t(
        'empty.description',
        'Import your characters with the weapons they wear from Enka, upload a scanner or backup file in Settings, or add weapons by hand.'
      )}
      actions={
        <>
          <EnkaImportButton />
          <Button
            variant="outlined"
            color="inherit"
            component={RouterLink}
            to="/setting"
            startIcon={<UploadIcon />}
          >
            {t('empty.upload', 'Upload a file')}
          </Button>
          <Button
            variant="outlined"
            color="inherit"
            onClick={onAdd}
            startIcon={<AddIcon />}
          >
            {t('empty.add', 'Add by hand')}
          </Button>
        </>
      }
    />
  )
}
