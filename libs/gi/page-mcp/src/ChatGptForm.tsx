import { giTokens } from '@genshin-optimizer/gi/theme'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import { Box, IconButton } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { boxSx } from './box'
import { chatGptForm } from './install'
import { useCopy } from './useCopy'

const hairline = `1px solid ${giTokens.hairline}`

/** What to enter in ChatGPT's form, field by field */
export function ChatGptForm({ onCopy }: { onCopy: () => void }) {
  return (
    <Box
      component="dl"
      sx={{
        m: 0,
        width: '100%',
        ...boxSx,
        fontSize: 13.5,
      }}
    >
      {chatGptForm.map(([field, values]) => (
        <Box
          key={field}
          sx={{
            display: 'grid',
            gridTemplateColumns: {
              xs: 'minmax(0, 11ch) minmax(0, 1fr)',
              sm: '170px minmax(0, 1fr)',
            },
            columnGap: 1.5,
            px: 2,
            py: 0.5,
            '& + &': { borderTop: hairline },
          }}
        >
          <Box component="dt" sx={{ py: 0.75, color: 'text.secondary' }}>
            {field}
          </Box>
          <Box component="dd" sx={{ m: 0 }}>
            {values.map((value) => (
              <Value
                key={value}
                text={value}
                isPick={field === 'Type'}
                onCopy={onCopy}
              />
            ))}
          </Box>
        </Box>
      ))}
    </Box>
  )
}

function Value({
  text,
  isPick,
  onCopy,
}: {
  text: string
  /** Picked there, not typed */
  isPick: boolean
  onCopy: () => void
}) {
  const { t } = useTranslation('ui')
  const { copied, copy } = useCopy(onCopy)
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        minHeight: 32,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: 13,
      }}
    >
      {text}
      {!isPick && (
        <IconButton
          size="small"
          aria-label={`${copied ? t('copied', 'Copied') : t('copy', 'Copy')}: ${text}`}
          onClick={() => copy(text)}
          sx={{ mr: -1.25, color: 'text.secondary' }}
        >
          {copied ? (
            <CheckRoundedIcon fontSize="small" />
          ) : (
            <ContentCopyIcon fontSize="small" />
          )}
        </IconButton>
      )}
    </Box>
  )
}
