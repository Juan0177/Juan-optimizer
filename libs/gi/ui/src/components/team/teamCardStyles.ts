import { allElementKeys } from '@genshin-optimizer/gi/consts'
import { giTokens } from '@genshin-optimizer/gi/theme'
import type { Theme } from '@mui/material'
import { alpha } from '@mui/material'
import { visuallyHidden } from '@mui/utils'
import { cardRadius, darkChip, rarityBg, strip, tileRadius } from './itemTile'
import { draggedMemberStyles } from './MoveGrip'

/** A card with room for the team on one row (narrower, a list has one card a row anyway) */
export const ROW_WIDTH = 1056

const parchment = (opacity: number) => alpha(giTokens.parchment, opacity)
const secondary = (theme: Theme) => theme.palette.text.secondary
const tabular = { fontVariantNumeric: 'tabular-nums' } as const
const oneLine = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
} as const
const round = (size: number, fontSize: number) =>
  ({
    width: size,
    height: size,
    display: 'grid',
    placeItems: 'center',
    borderRadius: '50%',
    backgroundColor: darkChip,
    fontSize,
  }) as const

/** Bare buttons and links: what is on them says what they look like */
export const bareButton = {
  position: 'relative',
  margin: 0,
  padding: 0,
  border: 0,
  outline: 0,
  color: 'inherit',
  fontFamily: 'inherit',
  textDecoration: 'none',
  background: 'none',
  cursor: 'pointer',
  userSelect: 'none',
  WebkitTapHighlightColor: 'transparent',
} as const

/** Rules for what has a `data-element`, by the element's colour */
const byElement = (theme: Theme, styles: (color: string) => object) =>
  Object.fromEntries(
    allElementKeys.map((element) => [
      `& [data-element="${element}"]`,
      styles(theme.palette[element].main),
    ])
  )

/**
 * A member: the tile, its name, gear and main stats on one raised panel, its base tinted with the
 * member's element, so each member's gear reads as theirs
 */
const memberStyles = (theme: Theme) =>
  ({
    '& .team-member': {
      ...bareButton,
      width: '100%',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'stretch',
      justifyContent: 'flex-start',
      textAlign: 'left',
      minWidth: 0,
      padding: '6px 6px 10px',
      borderRadius: cardRadius,
      border: `1px solid ${giTokens.hairline}`,
      background: `linear-gradient(to top, var(--tm-base), var(--tm-clear) 62%), ${giTokens.panelRaised}`,
      boxShadow: '0 1px 0 rgba(255, 255, 255, 0.03) inset',
      transition:
        'border-color 120ms ease, transform 160ms ease, box-shadow 160ms ease',
      containerType: 'inline-size',
      '&:hover': {
        borderColor: 'var(--tm-edge)',
        transform: 'translateY(-2px)',
        boxShadow: '0 10px 24px rgba(0, 0, 0, 0.45), 0 0 0 1px var(--tm-glow)',
      },
      '&:active': { transform: 'none' },
      '&:focus-visible': {
        outline: `2px solid ${giTokens.gold}`,
        outlineOffset: 2,
      },
      '@media (prefers-reduced-motion: reduce)': {
        transition: 'none',
        '&:hover': { transform: 'none' },
      },
    },
    '& .team-member-empty': {
      '--tm-edge': parchment(0.55),
      '--tm-glow': parchment(0.12),
      borderStyle: 'dashed',
      borderColor: giTokens.hairlineStrong,
      background: 'transparent',
    },
    '& .team-member-tile': {
      display: 'block',
      position: 'relative',
      borderRadius: tileRadius,
      overflow: 'hidden',
      boxShadow: '0 4px 12px rgba(0, 0, 0, 0.35)',
    },
    '& .tm-picture': {
      display: 'block',
      position: 'relative',
      aspectRatio: '1 / 1',
      '& > img': {
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        objectFit: 'contain',
        objectPosition: 'bottom',
      },
    },
    ...Object.fromEntries(
      Object.entries(rarityBg).map(([rarity, background]) => [
        `& [data-rarity="${rarity}"]`,
        { background },
      ])
    ),
    '& .tm-element': {
      ...round(28, 19),
      position: 'absolute',
      top: 6,
      left: 6,
      color: 'var(--tm-color)',
    },
    '& .tm-build': {
      ...round(24, 15),
      position: 'absolute',
      top: 6,
      right: 6,
      color: '#c49bf0',
      '&[data-build="real"]': { color: '#7fb0ea' },
    },
    '& .tm-cons': {
      ...tabular,
      position: 'absolute',
      bottom: 6,
      right: 6,
      padding: '0 6px',
      borderRadius: 10,
      backgroundColor: darkChip,
      color: giTokens.parchment,
      fontSize: '0.75rem',
      fontWeight: 700,
      lineHeight: '20px',
    },
    // the element's colour between the art and the level
    '& .tm-line': {
      display: 'block',
      height: 3,
      backgroundColor: 'var(--tm-color)',
    },
    '& .tm-level': {
      ...tabular,
      display: 'block',
      backgroundColor: strip.bg,
      color: strip.text,
      textAlign: 'center',
      fontSize: '0.8125rem',
      fontWeight: 700,
      lineHeight: `${strip.height}px`,
    },
    '& .team-member-empty .team-member-tile': {
      display: 'flex',
      flexDirection: 'column',
      boxShadow: 'none',
      color: secondary(theme),
      '& > :first-of-type': {
        aspectRatio: '1 / 1',
        display: 'grid',
        placeItems: 'center',
      },
      '& > :last-of-type': { height: strip.height + 3 },
    },
    // what the member brings
    '& .team-member-gear': {
      padding: '8px 4px 0',
      flexGrow: 1,
      display: 'flex',
      flexDirection: 'column',
      gap: 8,
    },
    '& .tm-name': {
      ...oneLine,
      display: 'block',
      fontSize: '0.9375rem',
      fontWeight: 600,
      lineHeight: 1.3,
    },
    '& .tm-gear': { display: 'flex', alignItems: 'center', gap: 6 },
    '& .tm-sets': { display: 'flex' },
    '& .tm-weapon': {
      display: 'block',
      position: 'relative',
      width: 44,
      height: 44,
      flexShrink: 0,
      borderRadius: '6px 14px 6px 6px',
    },
    '& .tm-set': {
      display: 'block',
      position: 'relative',
      width: 38,
      height: 38,
      flexShrink: 0,
      borderRadius: '50%',
      backgroundColor: giTokens.panelRaised,
      // a ring in the card's colour keeps an overlapping pair apart
      boxShadow: `0 0 0 2px ${giTokens.panel}`,
    },
    '& .tm-weapon > img, & .tm-set > img': {
      display: 'block',
      width: '100%',
      height: '100%',
    },
    '& .tm-badge': {
      ...tabular,
      position: 'absolute',
      right: -5,
      bottom: -4,
      padding: '0 4px',
      minWidth: 16,
      textAlign: 'center',
      borderRadius: 8,
      backgroundColor: giTokens.inkDeep,
      boxShadow: `0 0 0 1px ${giTokens.hairlineStrong}`,
      color: giTokens.parchment,
      fontSize: '0.6875rem',
      fontWeight: 700,
      lineHeight: '16px',
    },
    // a 2+2 pair: smaller and overlapping a little, so it fits beside the weapon
    '& .tm-pair .tm-set': { width: 32, height: 32 },
    '& .tm-pair > * + *': { marginLeft: -8 },
    '& .tm-mains': { display: 'flex', gap: 4, minHeight: 28 },
    '& .tm-main': {
      width: 28,
      height: 28,
      display: 'grid',
      placeItems: 'center',
      borderRadius: 8,
      backgroundColor: parchment(0.06),
      color: parchment(0.85),
      fontSize: 17,
    },
    '@container (max-width: 114px)': {
      '& .tm-weapon': { width: 38, height: 38 },
      '& .tm-gear': { gap: 4 },
    },
    // a narrow card (phones): smaller gear so the weapon and a 2+2 pair still fit on one row
    '@container (max-width: 100px)': {
      '& .tm-weapon': { width: 28, height: 28 },
      '& .tm-set, & .tm-pair .tm-set': { width: 22, height: 22 },
      '& .tm-pair > * + *': { marginLeft: -14 },
      '& .tm-main': { width: 20, height: 20, fontSize: 13 },
      '& .tm-element': { width: 20, height: 20, fontSize: 13, top: 4, left: 4 },
      '& .tm-cons': {
        fontSize: '0.625rem',
        lineHeight: '16px',
        padding: '0 4px',
      },
      '& .tm-name': { fontSize: '0.75rem', margin: '0 -4px' },
    },
  }) as const

/** The name and the optimizers on the left, then each member's tile with its gear beside it */
const rowStyles = {
  '& .team-card-body': {
    display: 'grid',
    gridTemplateColumns: 'clamp(304px, 25.5cqw, 360px) minmax(0, 1fr)',
    gridTemplateRows: '1fr 1fr',
    columnGap: 12,
  },
  '& .team-card-head': {
    alignSelf: 'end',
    paddingTop: 8,
    paddingBottom: 6,
    paddingRight: 0,
  },
  '& .team-card-title': {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 0,
  },
  '& .team-card-description': { flex: '0 0 auto', maxWidth: '100%' },
  '& .team-card-foot': {
    gridArea: '2 / 1',
    alignSelf: 'start',
    paddingRight: 0,
    paddingBottom: 8,
  },
  '& .team-card-party': {
    gridArea: '1 / 2 / 3 / 3',
    padding: '8px 8px 8px 0',
  },
  '& .tm-res-name': { display: 'none' },
  '& [data-found] .team-link-label': visuallyHidden,
  // (four elements beside two DPS)
  '& .team-card-foot:has([data-resonance="ProtectiveCanopy"]) .team-link-unit':
    { display: 'none' },
  '& .team-member': {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 6,
  },
  '& .team-member-tile': { width: 74, flexShrink: 0 },
  '& .team-member-empty .team-member-tile': {
    width: '100%',
    alignSelf: 'stretch',
    justifyContent: 'center',
    '& > :first-of-type': { aspectRatio: 'auto' },
    '& > :last-of-type': { display: 'none' },
  },
  '& .team-member-gear': {
    paddingTop: 0,
    paddingLeft: 10,
    minWidth: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignContent: 'center',
    columnGap: 10,
    rowGap: 6,
  },
  '& .tm-name': { width: '100%' },
  '& .tm-weapon': { width: 40, height: 40 },
  '& .tm-set': { width: 34, height: 34 },
  '& .tm-pair .tm-set': { width: 28, height: 28 },
  '& .tm-element': { width: 20, height: 20, fontSize: 13, top: 4, left: 4 },
  '& .tm-build': { width: 20, height: 20, fontSize: 13, top: 4, right: 4 },
  '& .tm-cons': {
    fontSize: '0.6875rem',
    lineHeight: '16px',
    padding: '0 4px',
    bottom: 4,
    right: 4,
  },
  '& .team-member-loading > *': { display: 'none' },
  '& .team-member-loading > :first-of-type': {
    display: 'block',
    aspectRatio: 'auto',
    height: '100%',
  },
} as const

/**
 * What a card's foot leaves out where its links (each wider with a DPS) and its resonances do not
 * fit side by side: first the resonances' names, then the optimizers' beside a DPS
 */
const footFitStyles = Object.assign(
  {},
  ...[0, 1, 2].map((found) => {
    const all = 485 + 74 * found
    const foot = `& .team-card-foot[data-dps="${found}"]`
    return {
      [`@container (max-width: ${all}px)`]: {
        [`${foot} .tm-res-name`]: { display: 'none' },
      },
      [`@container (max-width: ${all - 190}px)`]: {
        [`${foot} [data-found] .team-link-label`]: visuallyHidden,
      },
    }
  })
)

/** All of a team card, by the class of each part: worked out once, however many cards a list has */
export const teamCardStyles = (theme: Theme) =>
  ({
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    containerType: 'inline-size',
    containerName: 'team-card',
    borderRadius: 12,
    outline: `1px solid ${giTokens.hairline}`,
    outlineOffset: -1,
    backgroundColor: theme.palette.contentNormal.main,
    color: theme.palette.text.primary,
    transition: 'outline-color 120ms ease',
    '&[data-bgt="light"]': {
      backgroundColor: theme.palette.contentLight.main,
    },
    '&[data-bgt="dark"]': { backgroundColor: theme.palette.contentDark.main },
    '&:hover, &:focus-within': { outlineColor: giTokens.hairlineStrong },
    ...byElement(theme, (color) => ({
      '--tm-color': color,
      '--tm-base': alpha(color, 0.16),
      '--tm-clear': alpha(color, 0),
      '--tm-edge': alpha(color, 0.55),
      '--tm-glow': alpha(color, 0.12),
    })),
    '& .team-card-body': {
      flexGrow: 1,
      display: 'flex',
      flexDirection: 'column',
    },
    '& .team-card-head': {
      display: 'flex',
      alignItems: 'center',
      gap: 4,
      padding: '12px 16px 10px',
    },
    '& .team-card-open': {
      ...bareButton,
      flexGrow: 1,
      minWidth: 0,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'flex-start',
      justifyContent: 'center',
      textAlign: 'left',
      borderRadius: 8,
      '&[hidden]': { display: 'none' },
      '&:hover .team-card-name': { color: giTokens.goldLight },
      '&:focus-visible': {
        outline: `2px solid ${giTokens.gold}`,
        outlineOffset: 2,
      },
    },
    '& .team-card-title': {
      display: 'flex',
      alignItems: 'center',
      gap: 6,
      maxWidth: '100%',
    },
    '& .team-card-names': {
      display: 'flex',
      alignItems: 'center',
      gap: 6,
      minWidth: 0,
      maxWidth: '100%',
    },
    '& .team-card-name, & .team-card-description, & .tm-name': {
      letterSpacing: theme.typography.body1.letterSpacing,
    },
    '& .team-card-name': {
      ...oneLine,
      minWidth: 0,
      fontWeight: 650,
      fontSize: '1.125rem',
      lineHeight: 1.35,
      transition: 'color 120ms ease',
    },
    // what stands small beside the name
    '& .team-card-chip': {
      ...tabular,
      display: 'inline-flex',
      alignItems: 'center',
      gap: 2.8,
      padding: '0 6px',
      height: 20,
      borderRadius: 999,
      border: `1px solid ${giTokens.hairline}`,
      backgroundColor: parchment(0.04),
      color: secondary(theme),
      fontSize: '0.7rem',
      fontWeight: 600,
      flexShrink: 0,
      '&[data-team-cost], &[data-team-current-dps="found"]': {
        color: theme.palette.text.primary,
      },
      '& > svg': { fontSize: 12 },
    },
    '& .team-card-description': {
      ...oneLine,
      flex: '1 9 auto',
      minWidth: 0,
      fontSize: '0.8125rem',
      lineHeight: 1.5,
      color: secondary(theme),
    },
    // the actions only show where they are wanted (always on touch screens)
    '& .team-card-action': {
      ...bareButton,
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      alignSelf: 'center',
      flex: '0 0 auto',
      padding: 5,
      borderRadius: '50%',
      color: secondary(theme),
      opacity: 0,
      transition: 'opacity 120ms ease',
      '& > svg': { fontSize: '1.25rem' },
      '&:hover': {
        color: theme.palette.text.primary,
        backgroundColor: alpha(
          theme.palette.action.active,
          theme.palette.action.hoverOpacity
        ),
      },
      '&[data-danger]:hover': { color: theme.palette.error.main },
      '&:focus-visible': { outline: `2px solid ${giTokens.gold}` },
    },
    '& .team-card-action + .team-card-action': { marginLeft: -4 },
    '&:hover .team-card-action, &:focus-within .team-card-action': {
      opacity: 1,
    },
    '@media (hover: none)': {
      '& .team-card-action': {
        opacity: 1,
        '&:hover': { backgroundColor: 'transparent' },
      },
    },
    // the party: member cards of one height, tiles aligned at the top
    '& .team-card-party': {
      display: 'grid',
      gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
      alignItems: 'stretch',
      flexGrow: 1,
      columnGap: 10,
      padding: '0 16px 16px',
      // (a finger moves a member sideways: up and down still scrolls the page)
      '&[data-movable] > *': { touchAction: 'pan-y pinch-zoom' },
    },
    '& .team-card-foot': {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      padding: '0 16px 14px',
    },
    ...memberStyles(theme),
    ...footFitStyles,
    '& .team-card-party > .team-member[data-dragged]': draggedMemberStyles,
    [`@container team-card (min-width: ${ROW_WIDTH}px)`]: Object.fromEntries(
      Object.entries(rowStyles).map(([selector, styles]) => [
        selector.replace('&', '&[data-row]'),
        styles,
      ])
    ),
  }) as const

/** A team's optimizers side by side, each with the DPS its last run found */
export const teamLinksStyles = (theme: Theme) =>
  ({
    marginLeft: 'auto',
    display: 'flex',
    flexShrink: 0,
    overflow: 'hidden',
    borderRadius: 10,
    border: `1px solid ${giTokens.hairline}`,
    backgroundColor: parchment(0.035),
    '&[data-fill] > a': { flexGrow: 1 },
    [theme.breakpoints.down('sm')]: { '&[data-fill]': { flexGrow: 1 } },
    '& > a': {
      ...bareButton,
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      height: 32,
      padding: '0 10px',
      gap: 6,
      fontSize: '0.8125rem',
      fontWeight: 600,
      whiteSpace: 'nowrap',
      color: parchment(0.74),
      transition: 'color 120ms ease, background-color 120ms ease',
      '& > svg': { fontSize: 16, opacity: 0.85 },
      '&:hover': {
        color: giTokens.parchment,
        backgroundColor: parchment(0.07),
      },
      '&:focus-visible': {
        outline: `2px solid ${giTokens.gold}`,
        outlineOffset: -2,
      },
    },
    '& > a + a': { borderLeft: `1px solid ${giTokens.hairlineStrong}` },
    '& [data-team-dps]': { ...tabular, color: giTokens.parchment },
  }) as const

/** A party's elemental resonances side by side */
export const teamResonanceStyles = (theme: Theme) =>
  ({
    display: 'flex',
    columnGap: 14,
    minWidth: 0,
    '& > [data-resonance]': {
      display: 'flex',
      alignItems: 'center',
      gap: 5,
      fontSize: '0.8125rem',
      fontWeight: 550,
      whiteSpace: 'nowrap',
      color: secondary(theme),
      cursor: 'default',
    },
    '& .tm-res-elements': { display: 'flex', fontSize: 16, gap: 1 },
    '& [data-element]': { display: 'flex' },
    ...byElement(theme, (color) => ({ color })),
  }) as const
