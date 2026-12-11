import { useBoolState } from '@genshin-optimizer/common/react-util'
import { CardThemed, CodeBlock, ImgIcon } from '@genshin-optimizer/common/ui'
import { CharacterContext } from '@genshin-optimizer/gi/db-ui'
import ContentPasteIcon from '@mui/icons-material/ContentPaste'
import {
  Button,
  CardContent,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Link,
} from '@mui/material'
import { useContext, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { BuildTcContext } from '../../../BuildTcContext'
import { gcsimBuildFromTc, gcsimBuildText } from '../../../gcsim/gcsimConfig'
import gcsimIcon from './gcsim.png'

export default function GcsimButton({ disabled }: { disabled: boolean }) {
  const { t } = useTranslation(['page_character', 'settings'])
  const [open, onOpen, onClose] = useBoolState()
  const [copied, setCopied] = useState(false)
  const { character } = useContext(CharacterContext)
  const { buildTc } = useContext(BuildTcContext)
  const text = gcsimBuildText(gcsimBuildFromTc(character, buildTc))
  const copyToClipboard = () =>
    navigator.clipboard
      .writeText(text)
      .then(() => setCopied(true))
      .catch(console.error)

  return (
    <>
      <Button
        onClick={onOpen}
        startIcon={<ImgIcon src={gcsimIcon} />}
        disabled={disabled}
      >
        {t('tabTheorycraft.gcsimDialog.title')}
      </Button>
      <Dialog
        open={open}
        onClose={() => {
          setCopied(false)
          onClose()
        }}
        maxWidth="lg"
      >
        <DialogTitle>{t('tabTheorycraft.gcsimDialog.title')}</DialogTitle>
        <DialogContent>
          <DialogContentText>
            <Trans t={t} i18nKey="tabTheorycraft.gcsimDialog.content">
              Import this build into{' '}
              <Link href="https://gcsim.app/" target="_blank">
                gcsim
              </Link>{' '}
              by copying the code below.
            </Trans>
          </DialogContentText>
          <CardThemed>
            <CardContent>
              <CodeBlock text={text} />
            </CardContent>
          </CardThemed>
        </DialogContent>
        <DialogActions>
          <Button
            fullWidth
            color="info"
            onClick={copyToClipboard}
            startIcon={<ContentPasteIcon />}
          >
            {copied ? (
              t('tabTheorycraft.gcsimDialog.copied')
            ) : (
              <Trans t={t} i18nKey="settings:DatabaseCard.button.copy" />
            )}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  )
}
