import { htmlLang } from '@genshin-optimizer/gi/i18n'
import { Box, Link, Stack, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import type { Release } from '../../changelog/types'
import { releaseUrl } from '../../changelog/types'

/** "9 Nov 2026" in the reader's language (the date is a plain YYYY-MM-DD, no time zone shift) */
export function releaseDate(date: string, language = 'en') {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(htmlLang(language), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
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
        <Typography variant="subtitle1" component={headingLevel}>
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
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>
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
                      {item}
                    </Typography>
                  ))}
                </Box>
              </Box>
            )
        )}
      </Stack>
    </Box>
  )
}
