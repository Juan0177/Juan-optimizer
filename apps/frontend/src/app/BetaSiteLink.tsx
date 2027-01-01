import { giTokens } from '@genshin-optimizer/gi/theme'
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded'
import { alpha, Box, Link, Tooltip } from '@mui/material'
import { useTranslation } from 'react-i18next'

declare const __GO_BETA_LABEL__: string

/**
 * The beta's name ("7.3 beta v5"), on the beta site (gi-beta73.github.io) and local builds only. The
 * released build (stellaroptimizer.com) has none, so these links are not in it at all: the released
 * site never points at the beta.
 */
export const BETA =
  typeof __GO_BETA_LABEL__ === 'string' && __GO_BETA_LABEL__
    ? __GO_BETA_LABEL__
    : ''
/** The released site, for the beta's visitors */
const RELEASED_SITE = 'https://stellaroptimizer.com'

const { gold, goldLight, hairline } = giTokens

/**
 * Beside the logo on the beta: a tag with the beta its data are from, then (wide screens) a separate
 * link to the released site. One pill holding both read as if the released site were the beta.
 */
export function BetaBadge() {
  const { t } = useTranslation('ui')
  if (!BETA) return null
  return (
    <>
      <Tooltip
        title={t('betaSite.tagTip', {
          defaultValue:
            'You are on the beta ({{label}}): it includes unreleased content.',
          label: BETA,
        })}
      >
        <Box
          component="span"
          tabIndex={0}
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            height: 20,
            px: 0.875,
            ml: -0.25,
            flexShrink: 0,
            borderRadius: 999,
            fontSize: '0.6875rem',
            fontWeight: 700,
            letterSpacing: '0.03em',
            lineHeight: 1,
            whiteSpace: 'nowrap',
            color: goldLight,
            bgcolor: alpha(gold, 0.1),
            boxShadow: `inset 0 0 0 1px ${alpha(gold, 0.38)}`,
            cursor: 'default',
            '&:focus-visible': {
              outline: `2px solid ${gold}`,
              outlineOffset: 2,
            },
          }}
        >
          {BETA}
        </Box>
      </Tooltip>
      <Tooltip
        title={t(
          'betaSite.releasedTip',
          'stellaroptimizer.com: the released site, without unreleased content.'
        )}
      >
        <Link
          href={RELEASED_SITE}
          target="_blank"
          rel="noopener"
          underline="none"
          aria-label={t(
            'betaSite.releasedLabel',
            'Open the released site, stellaroptimizer.com'
          )}
          sx={{
            // (narrower, the tabs with their names and counts need the room; the footer has it too)
            display: 'none',
            '@media (min-width: 1536px)': { display: 'inline-flex' },
            alignItems: 'center',
            gap: 0.5,
            height: 26,
            px: 1,
            ml: 1,
            flexShrink: 0,
            borderRadius: 999,
            border: `1px solid ${hairline}`,
            color: 'text.secondary',
            fontSize: '0.75rem',
            fontWeight: 600,
            whiteSpace: 'nowrap',
            transition: 'color 120ms, border-color 120ms',
            '&:hover': { color: 'text.primary', borderColor: alpha(gold, 0.3) },
            '&:focus-visible': {
              outline: `2px solid ${gold}`,
              outlineOffset: 2,
            },
          }}
        >
          {t('betaSite.footer', 'Released site')}
          <OpenInNewRoundedIcon sx={{ fontSize: 13, opacity: 0.8 }} />
        </Link>
      </Tooltip>
    </>
  )
}

/** In the footer on the beta: the released site */
export function ReleasedSiteLink() {
  const { t } = useTranslation('ui')
  if (!BETA) return null
  return (
    <Link
      href={RELEASED_SITE}
      target="_blank"
      rel="noopener"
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
      {t('betaSite.footer', 'Released site')}
      <OpenInNewRoundedIcon sx={{ fontSize: 12 }} />
    </Link>
  )
}
