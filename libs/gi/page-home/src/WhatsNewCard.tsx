import { giTokens } from '@genshin-optimizer/gi/theme'
import {
  ChangelogDialog,
  hasEarlierReleases,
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
        }}
      >
        {whatsNew.map(({ version, date, title, notes, more }) => (
          <div key={version}>
            <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
              <Link
                href={releaseUrl(version)}
                target="_blank"
                rel="noopener noreferrer"
                color="inherit"
                underline="hover"
                sx={{ fontSize: 15, fontWeight: 650 }}
              >
                v{version}
              </Link>
              <Box
                component="span"
                sx={{ fontSize: 13, color: 'text.secondary' }}
              >
                {releaseDate(date, i18n.language)}
              </Box>
            </Box>
            {title && (
              <Box sx={{ mt: 0.5, color: 'text.secondary' }}>{title}</Box>
            )}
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
                <li key={note}>{note}</li>
              ))}
            </Box>
            {more > 0 && hasEarlierReleases && (
              <Link
                component="button"
                color="text.secondary"
                underline="hover"
                onClick={() => setOpen(true)}
                sx={{ mt: 1.25, pl: 2, fontSize: 13 }}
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
