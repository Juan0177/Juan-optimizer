import { EmptyState } from '@genshin-optimizer/common/ui'
import { FlowerIcon } from '@genshin-optimizer/gi/svgicons'
import AddIcon from '@mui/icons-material/Add'
import UploadIcon from '@mui/icons-material/Upload'
import { Button, Link } from '@mui/material'
import { Trans, useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'
import { EnkaImportButton } from '../database/EnkaImport'

/** The Artifacts page of an empty inventory: the ways to fill it */
export function AddArtInfo({ onAdd }: { onAdd: () => void }) {
  const { t } = useTranslation('artifact')
  return (
    <EmptyState
      icon={<FlowerIcon />}
      title={t('empty.title', 'No artifacts yet')}
      description={
        <Trans t={t} i18nKey="noArtifacts">
          {
            "Looks like you haven't added any artifacts yet. If you want, there are "
          }
          <Link component={RouterLink} to="/scanner">
            automatic scanners
          </Link>
          {' that can speed up the import process!'}
        </Trans>
      }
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
