import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import { IconButton, styled } from '@mui/material'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

const Root = styled('div')(({ theme }) => ({
  position: 'relative',
  padding: '12px 48px 12px 0',
  borderRadius: 8,
  backgroundColor: theme.palette.contentDark.main,
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  fontSize: 13,
  lineHeight: 1.6,
  overflowWrap: 'anywhere',
  whiteSpace: 'pre-wrap',
  '& code': { display: 'block', font: 'inherit', counterReset: 'line' },
  '& .line': {
    display: 'block',
    position: 'relative',
    counterIncrement: 'line',
    '&::before': {
      content: 'counter(line)',
      position: 'absolute',
      left: 0,
      width: 36,
      textAlign: 'right',
      textIndent: 0,
      color: theme.palette.text.disabled,
    },
  },
  '& .comment': { color: theme.palette.text.secondary },
}))

/** Where the text of a line starts (px), and how much further one it wraps to starts */
const GUTTER = 52
const WRAP = 24

/** Code to read or copy, its comments quieter */
export function CodeBlock({ text }: { text: string }) {
  const { t } = useTranslation('ui') // juanlab: testi traducibili
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return undefined
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <Root role="group" aria-label={t('codeSample', 'Code sample')}>
      <code>
        {text.split(/\r\n|\r|\n/).map((line, index) => {
          const indent = Math.max(0, line.search(/\S/))
          const comment = line.search(/(^|\s)\/\//)
          return (
            <span
              key={index}
              className="line"
              style={{
                paddingLeft: `calc(${GUTTER + WRAP}px + ${indent}ch)`,
                textIndent: `calc(-${WRAP}px - ${indent}ch)`,
              }}
            >
              {comment < 0 ? (
                line || ' '
              ) : (
                <>
                  {line.slice(0, comment)}
                  <span className="comment">{line.slice(comment)}</span>
                </>
              )}
            </span>
          )
        })}
      </code>
      <IconButton
        size="small"
        aria-label={
          copied ? t('codeCopied', 'Copied') : t('codeCopy', 'Copy code')
        }
        sx={{ position: 'absolute', top: 6, right: 6 }}
        onClick={() =>
          navigator.clipboard.writeText(text).then(() => setCopied(true))
        }
      >
        {copied ? (
          <CheckRoundedIcon fontSize="small" />
        ) : (
          <ContentCopyIcon fontSize="small" />
        )}
      </IconButton>
    </Root>
  )
}
