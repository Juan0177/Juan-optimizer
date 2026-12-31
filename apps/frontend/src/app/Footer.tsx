import { htmlLang } from '@genshin-optimizer/gi/i18n'
import { ChangelogDialog, currentRelease } from '@genshin-optimizer/gi/ui'
import GitHubIcon from '@mui/icons-material/GitHub'
import LocalCafeOutlinedIcon from '@mui/icons-material/LocalCafeOutlined'
import { AppBar, Box, Link, Skeleton, Typography } from '@mui/material'
import { Fragment, Suspense, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import {
  BUILDS_PATH,
  CALCULATOR_PATH,
  folderOf,
  NUMBER_PATHS,
  TEAMS_PATH,
} from '../../seo/paths'
import { ReleasedSiteLink } from './BetaSiteLink'
import { openFeedback } from './Feedback'

const GITHUB_URL = 'https://github.com/s-naveen/stellar-optimizer'
const GCSIM_URL = 'https://github.com/genshinsim/gcsim'
const KQMSIM_URL = 'https://github.com/KQM-git/kqmsim'
const BUY_ME_A_COFFEE_URL = 'https://www.buymeacoffee.com/neevans'
/** Buy Me a Coffee's yellow, kept to the cup and the outline so the footer stays quiet */
const COFFEE = '#FFDD00'
/** The static pages, made for search engines: plain addresses, no routes of the app's */
const PAGES = [
  [BUILDS_PATH, 'characterOptimizers'],
  [TEAMS_PATH, 'teamDps'],
  [CALCULATOR_PATH, 'dpsCalculator'],
  ['mcp/', 'mcp'],
  ['faq/', 'faq'],
  ['privacy/', 'privacy'],
] as const

export default function Footer() {
  return (
    <Suspense fallback={<Skeleton variant="rectangular" height={64} />}>
      <FooterContent />
    </Suspense>
  )
}
function FooterContent() {
  const { t, i18n } = useTranslation('ui')
  const folder = folderOf(htmlLang(i18n.resolvedLanguage ?? 'en'))
  const [changelogOpen, setChangelogOpen] = useState(false)
  return (
    <AppBar
      component="footer"
      position="static"
      sx={{ bgcolor: 'neutral800.main' }}
      elevation={0}
    >
      <Box
        sx={{
          pl: 2,
          // (the floating Feedback button sits over the footer's right end on larger screens)
          pr: { xs: 2, sm: 19 },
          py: 1,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          columnGap: 2,
          rowGap: 1,
        }}
      >
        <Typography
          variant="caption"
          component="div"
          sx={{
            flex: '1 1 300px',
            display: 'flex',
            flexWrap: 'wrap',
            columnGap: 1,
            color: 'neutral400.main',
            fontSize: 11,
          }}
        >
          <span>
            <Trans t={t} i18nKey="ui:rightsDisclaimer">
              Stellar Optimizer is not affiliated with or endorsed by HoYoverse.
            </Trans>
          </span>
          <span>
            <Trans
              t={t}
              i18nKey="ui:frameDataCredit"
              defaults="Frames: <gcsim>gcsim</gcsim>/<kqmsim>kqmsim</kqmsim>"
              components={{
                gcsim: (
                  <Link
                    href={GCSIM_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    color="inherit"
                    underline="hover"
                  />
                ),
                kqmsim: (
                  <Link
                    href={KQMSIM_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    color="inherit"
                    underline="hover"
                  />
                ),
              }}
            />
          </span>
        </Typography>
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            columnGap: 1.5,
            rowGap: 0.5,
          }}
        >
          <Typography variant="caption" sx={{ color: 'neutral400.main' }}>
            {PAGES.map(([address, name], i) => (
              <Fragment key={address}>
                {i > 0 && ' · '}
                <Link
                  href={
                    NUMBER_PATHS.includes(address) ? folder + address : address
                  }
                  color="inherit"
                  underline="hover"
                >
                  {t(name)}
                </Link>
              </Fragment>
            ))}
          </Typography>
          <ReleasedSiteLink />
          {/* (phones have no floating Feedback button: here and in the menu) */}
          <Link
            component="button"
            type="button"
            onClick={openFeedback}
            color="inherit"
            underline="hover"
            variant="caption"
            sx={{
              display: { xs: 'inline', sm: 'none' },
              color: 'text.secondary',
            }}
          >
            {t('feedback.button', 'Feedback')}
          </Link>
          <Link
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            underline="none"
            variant="caption"
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.5,
              color: 'neutral400.main',
              transition: 'color 120ms',
              '&:hover': { color: 'neutral300.main' },
            }}
          >
            <GitHubIcon sx={{ fontSize: 14 }} />
            {t('github', 'GitHub')}
          </Link>
          {/* this build's version: opens the changelog */}
          <Link
            component="button"
            type="button"
            onClick={() => setChangelogOpen(true)}
            underline="none"
            variant="caption"
            title={t('changelog.open', 'Changelog')}
            sx={{
              color: 'neutral400.main',
              fontVariantNumeric: 'tabular-nums',
              transition: 'color 120ms',
              '&:hover': { color: 'neutral300.main' },
            }}
          >
            v{currentRelease.version}
          </Link>
          <Link
            href={BUY_ME_A_COFFEE_URL}
            target="_blank"
            rel="noopener noreferrer"
            underline="none"
            variant="caption"
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.5,
              px: 1,
              py: 0.25,
              borderRadius: 999,
              border: `1px solid ${COFFEE}47`,
              color: 'neutral300.main',
              lineHeight: 1.6,
              transition:
                'color 120ms, border-color 120ms, background-color 120ms',
              '&:hover': {
                color: COFFEE,
                borderColor: `${COFFEE}99`,
                bgcolor: `${COFFEE}14`,
              },
            }}
          >
            <LocalCafeOutlinedIcon sx={{ fontSize: 14, color: COFFEE }} />
            {t('buyMeACoffee', 'Buy me a coffee')}
          </Link>
        </Box>
      </Box>
      <ChangelogDialog
        open={changelogOpen}
        onClose={() => setChangelogOpen(false)}
      />
    </AppBar>
  )
}
