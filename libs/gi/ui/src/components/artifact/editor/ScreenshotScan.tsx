import { CardThemed, ModalWrapper } from '@genshin-optimizer/common/ui'
import { shouldShowDevComponents } from '@genshin-optimizer/common/util'
import type { Processed } from '@genshin-optimizer/gi/art-scanner'
import { giTokens } from '@genshin-optimizer/gi/theme'
import HelpOutlineRoundedIcon from '@mui/icons-material/HelpOutlineRounded'
import PhotoCameraRoundedIcon from '@mui/icons-material/PhotoCameraRounded'
import {
  Box,
  Button,
  IconButton,
  LinearProgress,
  Stack,
  Typography,
} from '@mui/material'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { UploadExplainationModal } from './UploadExplainationModal'

export type ScanCounts = {
  processedNum: number
  outstandingNum: number
  scanningNum: number
}

/** Reads artifacts from screenshots: choose or paste them, one after the other fills the form */
export function ScreenshotScan({
  onFiles,
  counts: { processedNum, outstandingNum, scanningNum },
  scanned: { fileName, imageURL, debugImgs, texts } = {},
  onClear,
}: {
  onFiles: (files: FileList | null) => void
  counts: ScanCounts
  /** The one in the form */
  scanned?: Partial<Omit<Processed, 'artifact'>>
  /** Forgets the ones still to come */
  onClear: () => void
}) {
  const { t } = useTranslation('artifact')
  const [help, setHelp] = useState(false)
  const total = processedNum + outstandingNum + scanningNum
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
        p: 1.25,
        borderRadius: 1,
        bgcolor: giTokens.panelDark,
        boxShadow: `inset 0 0 0 1px ${giTokens.hairline}`,
      }}
    >
      <UploadExplainationModal modalShow={help} hide={() => setHelp(false)} />
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
        <Button
          component="label"
          color="inherit"
          startIcon={<PhotoCameraRoundedIcon />}
          sx={{ mr: 'auto' }}
        >
          {t('editor.uploadBtn')}
          <input
            hidden
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => {
              onFiles(e.target.files)
              // (the same file can be chosen again)
              e.target.value = ''
            }}
          />
        </Button>
        {shouldShowDevComponents && debugImgs && (
          <DebugModal imgs={debugImgs} />
        )}
        <IconButton
          onClick={() => setHelp(true)}
          aria-label={t(
            'editor.scanHelp.title',
            'Scan artifacts from screenshots'
          )}
        >
          <HelpOutlineRoundedIcon />
        </IconButton>
      </Box>
      {imageURL && (
        <Box
          component="img"
          src={imageURL}
          alt={fileName || 'Screenshot to parse for artifact values'}
          sx={{
            alignSelf: 'center',
            width: '100%',
            maxWidth: 350,
            borderRadius: 1.5,
          }}
        />
      )}
      {!!total && (
        <Box>
          <LinearProgress
            variant="buffer"
            value={(100 * processedNum) / total}
            valueBuffer={(100 * (processedNum + scanningNum)) / total}
          />
          <Box sx={{ display: 'flex', alignItems: 'center', mt: 0.5 }}>
            <Typography
              sx={{ flexGrow: 1, fontSize: 13, color: 'text.secondary' }}
            >
              {t('editor.queue', {
                defaultValue_one: '{{count}} screenshot to go',
                defaultValue_other: '{{count}} screenshots to go',
                count: total,
              })}
            </Typography>
            <Button size="small" color="inherit" onClick={onClear}>
              {t('editor.queueClear', 'Stop')}
            </Button>
          </Box>
        </Box>
      )}
      {shouldShowDevComponents && texts && (
        <Box sx={{ fontSize: 12.5 }}>
          {Object.entries(texts).map(([key, text]) => (
            <div key={key}>{text}</div>
          ))}
        </Box>
      )}
    </Box>
  )
}

function DebugModal({ imgs }: { imgs: Record<string, string> }) {
  const [show, setShow] = useState(false)
  return (
    <>
      <Button color="warning" onClick={() => setShow(true)}>
        DEBUG
      </Button>
      <ModalWrapper open={show} onClose={() => setShow(false)}>
        <CardThemed sx={{ p: 2 }}>
          <Stack spacing={1}>
            {Object.entries(imgs).map(([key, url]) => (
              <Box key={key}>
                <Typography>{key}</Typography>
                <Box component="img" src={url} maxWidth="100%" />
              </Box>
            ))}
          </Stack>
        </CardThemed>
      </ModalWrapper>
    </>
  )
}
