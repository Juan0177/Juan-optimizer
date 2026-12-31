import { giTokens } from '@genshin-optimizer/gi/theme'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import { ButtonBase } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { boxSx } from './box'
import { useCopy } from './useCopy'

/** Something to say to an AI agent: a click copies it */
export function CopyText({
  text,
  onCopy,
}: {
  text: string
  onCopy: () => void
}) {
  const { t } = useTranslation('ui')
  const { copied, copy } = useCopy(onCopy)
  const Icon = copied ? CheckRoundedIcon : ContentCopyIcon
  return (
    <ButtonBase
      onClick={() => copy(text)}
      aria-label={`${copied ? t('copied', 'Copied') : t('copy', 'Copy')}: ${text}`}
      sx={{
        width: '100%',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: 1.5,
        pl: 2,
        pr: 1.375,
        py: 1.5,
        textAlign: 'left',
        userSelect: 'text',
        ...boxSx,
        fontSize: 14,
        lineHeight: 1.5,
        overflowWrap: 'anywhere',
        '& svg': { flexShrink: 0, fontSize: 20, color: 'text.secondary' },
        '&:hover svg': { color: 'text.primary' },
        '&.Mui-focusVisible': {
          outline: `2px solid ${giTokens.gold}`,
          outlineOffset: 2,
        },
      }}
    >
      {text}
      <Icon />
    </ButtonBase>
  )
}
