import { getThemeChoice, giTokens } from '@genshin-optimizer/gi/theme'
import { alpha, type Theme } from '@mui/material'

/**
 * A tile's surface (solid: the art behind it fades into it). juanlab: per theme, between its
 * panel and raised panel (Stellar's own grey with the Stellar theme)
 */
export const TILE = (
  {
    stellar: '#1c1c20',
    juanlab: '#121a2b',
    go: '#222e45',
  } as const
)[getThemeChoice()]
export const BENTO_EASE = 'cubic-bezier(.2, .7, .2, 1)'
export const bentoTileSx = {
  position: 'relative',
  minWidth: 0,
  borderRadius: '20px',
  bgcolor: TILE,
  border: `1px solid ${alpha(giTokens.parchment, 0.06)}`,
} as const
/**
 * A tile coming in: a fade and a short rise, after its turn (`animationDelay`). Not kept once in
 * (`backwards`): a kept `transform: none` would override the hover lift and the press.
 */
export const bentoTileInSx = {
  '@keyframes bentoTileIn': {
    from: { opacity: 0, transform: 'translateY(16px) scale(.985)' },
    to: { opacity: 1, transform: 'none' },
  },
  animation: `bentoTileIn .6s ${BENTO_EASE} backwards`,
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
} as const

/**
 * A tile that is clicked: its surface, a brighter edge and shadow with its art (`.member-art`)
 * drifting on hover, a press, its ring when selected, coming in after `revealDelay` ms. The tile
 * itself does not lift: lifted off a pointer resting on its edge, it flickered in and out of hover.
 */
export function bentoActionTileSx(
  theme: Theme,
  selected?: boolean,
  revealDelay?: number
) {
  return {
    ...bentoTileSx,
    overflow: 'hidden',
    containerType: 'inline-size',
    transition: `transform .3s ${BENTO_EASE}, box-shadow .3s ${BENTO_EASE}, border-color .2s, background-color .2s`,
    '& .member-art img': { transition: `transform .9s ${BENTO_EASE}` },
    '@media (hover: hover)': {
      '&:hover': {
        boxShadow: '0 24px 48px -20px rgba(0, 0, 0, .8)',
        borderColor: alpha(giTokens.parchment, 0.16),
        '& .member-art img:first-of-type': { transform: 'scale(1.03)' },
        '& .member-art img:nth-of-type(2)': {
          transform: 'translateY(-4px) scale(1.035)',
        },
      },
    },
    '&:active': { transform: 'scale(.995)' },
    ...(selected && {
      borderColor: alpha(theme.palette.text.primary, 0.6),
      boxShadow: `0 0 0 1px ${alpha(theme.palette.text.primary, 0.6)}`,
    }),
    ...(revealDelay !== undefined && {
      ...bentoTileInSx,
      animationDelay: `${revealDelay}ms`,
    }),
    '@media (prefers-reduced-motion: reduce)': {
      transition: 'none',
      animation: 'none',
      '&:hover, &:active': { transform: 'none' },
      '& .member-art img': { transition: 'none' },
    },
  } as const
}
