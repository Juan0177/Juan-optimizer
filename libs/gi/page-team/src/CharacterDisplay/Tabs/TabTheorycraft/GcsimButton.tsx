import { useBoolState } from '@genshin-optimizer/common/react-util'
import { ImgIcon } from '@genshin-optimizer/common/ui'
import { CharacterContext } from '@genshin-optimizer/gi/db-ui'
import {
  gcsimBuildFromTc,
  gcsimBuildText,
} from '@genshin-optimizer/gi/team-play'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import CloseIcon from '@mui/icons-material/Close'
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded'
import {
  Box,
  Button,
  Dialog,
  IconButton,
  Link,
  Typography,
} from '@mui/material'
import { useContext, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { BuildTcContext } from '../../../BuildTcContext'
import { insetSx, tokens, type } from '../../../TeamOptimize/ui'
import gcsimIcon from './gcsim.png'

export default function GcsimButton({ disabled }: { disabled: boolean }) {
  const { t } = useTranslation(['page_character', 'ui'])
  const [open, onOpen, onClose] = useBoolState()
  return (
    <>
      <Button
        variant="outlined"
        color="inherit"
        onClick={onOpen}
        startIcon={<ImgIcon src={gcsimIcon} />}
        disabled={disabled}
      >
        {t('tabTheorycraft.gcsimDialog.title')}
      </Button>
      <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
        {open && <GcsimText onClose={onClose} />}
      </Dialog>
    </>
  )
}

/** The build in gcsim's own words, to copy */
function GcsimText({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation(['page_character', 'ui'])
  const { character } = useContext(CharacterContext)
  const { buildTc } = useContext(BuildTcContext)
  const [copied, setCopied] = useState(false)
  const text = gcsimBuildText(gcsimBuildFromTc(character, buildTc))
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 1.25,
        px: tokens.pad,
        pt: 1.25,
        pb: tokens.pad,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Typography component="h2" sx={{ ...type.section, mr: 'auto' }}>
          {t('tabTheorycraft.gcsimDialog.title')}
        </Typography>
        <IconButton onClick={onClose} aria-label={t('ui:close')}>
          <CloseIcon />
        </IconButton>
      </Box>
      <Typography sx={type.label}>
        <Trans t={t} i18nKey="tabTheorycraft.gcsimDialog.content">
          Import this build into{' '}
          <Link href="https://gcsim.app/" target="_blank">
            gcsim
          </Link>{' '}
          by copying the code below.
        </Trans>
      </Typography>
      <Box
        component="pre"
        sx={{
          ...insetSx,
          m: 0,
          px: 1.5,
          py: 1.25,
          fontSize: 12.5,
          lineHeight: '20px',
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere',
        }}
      >
        {text}
      </Box>
      <Button
        onClick={() =>
          navigator.clipboard
            .writeText(text)
            .then(() => setCopied(true))
            .catch(console.error)
        }
        startIcon={copied ? <CheckRoundedIcon /> : <ContentCopyRoundedIcon />}
        sx={[giCtaSx, { alignSelf: 'end' }]}
      >
        {copied
          ? t('tabTheorycraft.gcsimDialog.copiedShort', 'Copied')
          : t('tabTheorycraft.gcsimDialog.copy', 'Copy')}
      </Button>
    </Box>
  )
}
