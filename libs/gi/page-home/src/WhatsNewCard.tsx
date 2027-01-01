import { LeftToRight } from '@genshin-optimizer/common/ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import {
  ChangelogDialog,
  hasEarlierReleases,
  noteParts,
  ReleaseNote,
  releaseDate,
  releaseUrl,
  whatsNew,
} from '@genshin-optimizer/gi/ui'
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded'
import { Box, Button, Link } from '@mui/material'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SectionTitle } from './SectionTitle'

/** What the latest releases brought (of what users notice), and the whole changelog a click away */
export default function WhatsNewCard() {
  const { t, i18n } = useTranslation('ui')
  const titleId = useId()
  const [open, setOpen] = useState(false)
  return (
    <Box
      component="section"
      aria-labelledby={titleId}
      sx={{ display: 'flex', flexDirection: 'column' }}
    >
      <SectionTitle
        id={titleId}
        end={
          hasEarlierReleases && (
            <Button
              size="small"
              variant="text"
              color="inherit"
              endIcon={<ChevronRightRoundedIcon />}
              onClick={() => setOpen(true)}
              sx={{ color: 'text.secondary' }}
            >
              {t('changelog.allChanges', 'Full changelog')}
            </Button>
          )
        }
      >
        {t('changelog.whatsNew', 'What’s new')}
      </SectionTitle>
      <Box
        sx={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          gap: 2.25,
          p: 2,
          borderRadius: '12px',
          bgcolor: giTokens.panel,
          border: `1px solid ${giTokens.hairline}`,
          fontSize: 14,
          lineHeight: 1.5,
          containerType: 'inline-size',
        }}
      >
        {whatsNew.map(({ version, date, title, notes, more }) => (
          <div key={version}>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'baseline',
                flexWrap: 'wrap',
                columnGap: 1,
              }}
            >
              <Link
                href={releaseUrl(version)}
                target="_blank"
                rel="noopener noreferrer"
                color="inherit"
                underline="hover"
                sx={
                  title
                    ? {
                        fontSize: 22,
                        fontWeight: 700,
                        letterSpacing: '-0.02em',
                      }
                    : { fontSize: 15, fontWeight: 650 }
                }
              >
                {title
                  ? `Stellar Optimizer ${version.replace(/\.0$/, '')}`
                  : `v${version}`}
              </Link>
              <Box
                component="span"
                sx={{ fontSize: 13, color: 'text.secondary' }}
              >
                {releaseDate(date, i18n.language)}
              </Box>
            </Box>
            <LeftToRight>
              {title ? (
                <Highlights title={title} notes={notes} />
              ) : (
                <Box
                  component="ul"
                  sx={{
                    m: 0,
                    mt: 1.25,
                    p: 0,
                    display: 'grid',
                    gap: 1,
                    listStyle: 'none',
                    '& li': {
                      position: 'relative',
                      pl: 2,
                      '&::before': {
                        content: '""',
                        position: 'absolute',
                        left: 0,
                        top: '0.62em',
                        width: 5,
                        height: 5,
                        borderRadius: '50%',
                        bgcolor: giTokens.hairlineStrong,
                      },
                    },
                  }}
                >
                  {notes.map((note) => (
                    <li key={note}>
                      <ReleaseNote>{note}</ReleaseNote>
                    </li>
                  ))}
                </Box>
              )}
            </LeftToRight>
            {more > 0 && hasEarlierReleases && (
              <Link
                component="button"
                color="text.secondary"
                underline="hover"
                onClick={() => setOpen(true)}
                sx={{ mt: title ? 2 : 1.25, pl: title ? 0 : 2, fontSize: 13 }}
              >
                {t('changelog.more', {
                  defaultValue_one: '{{count}} more',
                  defaultValue_other: '{{count}} more',
                  count: more,
                })}
              </Link>
            )}
          </div>
        ))}
      </Box>
      <ChangelogDialog open={open} onClose={() => setOpen(false)} />
    </Box>
  )
}

/** What a big release is about, and its main notes side by side, each under its subject */
function Highlights({ title, notes }: { title: string; notes: string[] }) {
  return (
    <>
      <Box
        sx={{
          mt: 0.5,
          maxWidth: 760,
          fontSize: 15,
          color: 'text.secondary',
          textWrap: 'pretty',
        }}
      >
        {title}
      </Box>
      <Box
        component="ul"
        sx={{
          m: 0,
          mt: 2.25,
          p: 0,
          display: 'grid',
          columnGap: 3.5,
          rowGap: 2.25,
          listStyle: 'none',
          '@container (min-width: 520px)': {
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          },
          '@container (min-width: 900px)': {
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          },
        }}
      >
        {notes.map((note) => {
          const { subject, text } = noteParts(note)
          return (
            <li key={note}>
              <Box sx={{ fontWeight: 650 }}>
                {subject?.replace(/[.,]$/, '')}
              </Box>
              <Box sx={{ color: 'text.secondary', textWrap: 'pretty' }}>
                {text}
              </Box>
            </li>
          )
        })}
      </Box>
    </>
  )
}
