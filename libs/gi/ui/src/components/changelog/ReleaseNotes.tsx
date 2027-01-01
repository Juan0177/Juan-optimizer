import { LeftToRight } from '@genshin-optimizer/common/ui'
import { htmlLang } from '@genshin-optimizer/gi/i18n'
import { Box, Link, Stack, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import type { Release } from '../../changelog/types'
import { noteParts, releaseUrl } from '../../changelog/types'

/** "9 Nov 2026" in the reader's language (the date is a plain YYYY-MM-DD, no time zone shift) */
export function releaseDate(date: string, language = 'en') {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(htmlLang(language), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

/** A note, its subject in bold when it starts with one */
export function ReleaseNote({ children }: { children: string }) {
  const { subject, text } = noteParts(children)
  if (!subject) return text
  return (
    <>
      <Box component="strong" sx={{ fontWeight: 650 }}>
        {subject}
      </Box>{' '}
      {text}
    </>
  )
}

/** One release: version, date and its notes, grouped (new, improved, fixed) */
export function ReleaseNotes({
  release,
  headingLevel = 'h3',
}: {
  release: Release
  headingLevel?: 'h2' | 'h3'
}) {
  const { t, i18n } = useTranslation('ui')
  const groups = [
    [t('changelog.new', 'New'), release.new],
    [t('changelog.improved', 'Improved'), release.improved],
    [t('changelog.fixed', 'Fixed'), release.fixed],
  ] as const
  return (
    <Box>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'baseline',
          flexWrap: 'wrap',
          columnGap: 1,
        }}
      >
        <Typography
          variant={release.title ? 'h6' : 'subtitle1'}
          component={headingLevel}
        >
          <Link
            href={releaseUrl(release.version)}
            target="_blank"
            rel="noopener noreferrer"
            color="inherit"
            underline="hover"
            sx={{ fontWeight: 600 }}
          >
            v{release.version}
          </Link>
        </Typography>
        <Typography variant="caption" sx={{ color: 'neutral400.main' }}>
          {releaseDate(release.date, i18n.language)}
        </Typography>
      </Box>
      {release.title && (
        <Typography sx={{ mt: 0.25, mb: 1.5, textWrap: 'pretty' }}>
          {release.title}
        </Typography>
      )}
      <Stack spacing={1}>
        {groups.map(
          ([label, items]) =>
            !!items?.length && (
              <Box key={label}>
                <Typography
                  sx={{
                    fontSize: 13,
                    fontWeight: 650,
                    color: 'text.secondary',
                  }}
                >
                  {label}
                </Typography>
                <LeftToRight>
                  <Box
                    component="ul"
                    sx={{
                      m: 0,
                      pl: 2.25,
                      '& li': { mb: 0.5 },
                      '& li::marker': { color: 'neutral400.main' },
                    }}
                  >
                    {items.map((item) => (
                      <Typography component="li" variant="body2" key={item}>
                        <ReleaseNote>{item}</ReleaseNote>
                      </Typography>
                    ))}
                  </Box>
                </LeftToRight>
              </Box>
            )
        )}
      </Stack>
    </Box>
  )
}
