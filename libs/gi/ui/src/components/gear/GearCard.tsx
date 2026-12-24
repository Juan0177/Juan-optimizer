import { css, type SerializedStyles } from '@emotion/react'
import { giTokens } from '@genshin-optimizer/gi/theme'
import type { Theme } from '@mui/material'
import { alpha, styled } from '@mui/material'
import type { ReactNode } from 'react'
import { pieceSx } from './GearParts'

/** The height of a list's cards (px): one for all of them, so a list can hold only those in view */
export const ARTIFACT_CARD_HEIGHT = 212
export const WEAPON_CARD_HEIGHT = 144
/** The least width of a list's cards (px) */
export const GEAR_CARD_WIDTH = 288

/** What the buttons of a list card look like, on whatever root holds them */
export const cardButtonsSx = (theme: Theme) =>
  ({
    '& button': {
      margin: 0,
      padding: 0,
      border: 0,
      font: 'inherit',
      color: 'inherit',
      textAlign: 'left',
      background: 'none',
      cursor: 'pointer',
    },
    '& button:focus-visible': {
      outline: `2px solid ${giTokens.gold}`,
      outlineOffset: '-2px',
    },
    '& button:disabled': { cursor: 'default' },
    '& .g-btn': {
      display: 'inline-grid',
      gridAutoFlow: 'column',
      placeItems: 'center',
      flexShrink: 0,
      minWidth: 32,
      height: 32,
      borderRadius: 8,
      fontSize: 12.5,
      color: theme.palette.text.secondary,
      transition: 'color .12s, background-color .12s, opacity .12s',
      '& svg': { fontSize: 18 },
      '&:hover:not(:disabled)': {
        color: theme.palette.text.primary,
        backgroundColor: alpha(giTokens.parchment, 0.07),
      },
      '&:disabled': { opacity: 0.35 },
    },
    // (with a word beside its icon)
    '& .g-btn[data-text]': { gap: '6px', padding: '0 10px 0 8px' },
    '& .g-btn.g-danger:hover:not(:disabled)': {
      color: theme.palette.error.main,
      backgroundColor: alpha(theme.palette.error.main, 0.12),
    },
  }) as const

const gearCardStyles = (theme: Theme) =>
  ({
    ...pieceSx(theme),
    ...cardButtonsSx(theme),
    '--stats': '176px',
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    minWidth: 0,
    overflow: 'hidden',
    borderRadius: 12,
    backgroundColor: giTokens.panel,
    // (its edge, over its picture too)
    '&::after': {
      content: '""',
      position: 'absolute',
      inset: 0,
      borderRadius: 'inherit',
      boxShadow: `inset 0 0 0 1px ${giTokens.hairline}`,
      pointerEvents: 'none',
      transition: 'box-shadow .12s',
    },
    '&:hover::after': {
      boxShadow: `inset 0 0 0 1px ${giTokens.hairlineStrong}`,
    },
    '& .g-body': {
      display: 'flex',
      flexDirection: 'column',
      flex: 1,
      width: '100%',
      minWidth: 0,
    },
    '& button.g-body': {
      transition: 'background-color .12s',
      '&:hover': { backgroundColor: alpha(giTokens.parchment, 0.03) },
      '&:focus-visible': { borderRadius: 12 },
    },
    '& .g-face': { display: 'flex', height: 136, flexShrink: 0 },
    // (rules of their own: the same key would take the place of `pieceSx`'s)
    '& .g-face .g-stats': { padding: '8px 12px 8px 14px', fontSize: 17 },
    '& .g-face .g-stat': { gap: '6px' },
    '& .g-pic .g-main': {
      bottom: 8,
      height: 27,
      padding: '0 11px 0 9px',
      fontSize: 17,
      borderRadius: '14px',
    },
    // (a weapon: its name, its type and its two stats beside each other)
    '&[data-weapon-card]': {
      '--stats': '64%',
      '& .g-face': { height: 104 },
      '& .g-face .g-stats': {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'stretch',
        padding: '10px 12px 9px',
      },
    },
    '& .g-name': {
      display: '-webkit-box',
      WebkitBoxOrient: 'vertical',
      WebkitLineClamp: 2,
      overflow: 'hidden',
      fontSize: 14.5,
      fontWeight: 650,
      letterSpacing: '-0.005em',
      lineHeight: 1.25,
    },
    '& .g-type': {
      display: 'flex',
      alignItems: 'center',
      gap: '5px',
      marginTop: '2px',
      fontSize: 12.5,
      color: theme.palette.text.secondary,
      '& img': { width: 15, height: 15, opacity: 0.8 },
    },
    '& .g-two': { display: 'flex', gap: '16px', marginTop: 'auto' },
    // (on its picture's corner)
    '& .g-lock': {
      position: 'absolute',
      top: 2,
      right: 'calc(var(--stats) + 2px)',
      color: '#fff',
      '& svg': { filter: `drop-shadow(0 1px 2px ${alpha('#000', 0.7)})` },
      '&:hover:not(:disabled)': {
        color: '#fff',
        backgroundColor: 'rgba(17, 16, 20, .5)',
      },
    },
    '& .g-lock[data-off]': { opacity: 0.6 },
    '& .g-lock[data-off]:hover': { opacity: 1 },
    '& span.g-lock': { display: 'grid' },
    // its set (in full, on two lines if need be), and what its rolls are worth together
    '& .g-set': {
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
      flex: 1,
      minWidth: 0,
      padding: '3px 12px 0 14px',
      fontSize: 13.5,
      lineHeight: 1.25,
      color: alpha(giTokens.parchment, 0.88),
    },
    // (for a character: its tier's steps, along its picture)
    '& .g-steps': { height: 3, marginBottom: '-3px' },
    '& .g-setname': {
      display: '-webkit-box',
      WebkitBoxOrient: 'vertical',
      WebkitLineClamp: 2,
      flex: 1,
      minWidth: 0,
      lineHeight: 1.18,
      overflow: 'hidden',
    },
    '& .g-sum': {
      flexShrink: 0,
      whiteSpace: 'nowrap',
      color: theme.palette.text.secondary,
      '& b': {
        display: 'inline-block',
        padding: '3px 7px',
        lineHeight: 1.15,
        fontWeight: 650,
        color: 'var(--roll)',
        backgroundColor: 'color-mix(in srgb, var(--roll) 16%, transparent)',
        borderRadius: '6px',
      },
    },
    // who wears it, and what can be done with it
    '& .g-bar': {
      display: 'flex',
      alignItems: 'center',
      gap: '2px',
      minHeight: 40,
      padding: '3px 6px 5px 8px',
    },
    '& .g-who': {
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      flex: '0 1 auto',
      minWidth: 0,
      height: 32,
      marginRight: 'auto',
      paddingRight: '8px',
      paddingLeft: '4px',
      borderRadius: 8,
      fontSize: 13,
      transition: 'background-color .12s',
      '& > img, & > .g-none': {
        width: 24,
        height: 24,
        flexShrink: 0,
        borderRadius: '50%',
        backgroundColor: alpha(giTokens.parchment, 0.08),
        objectFit: 'cover',
      },
      '& > .g-none': {
        display: 'grid',
        placeItems: 'center',
        color: theme.palette.text.secondary,
        '& svg': { fontSize: 14 },
      },
      '& > span:not(.g-none)': {
        minWidth: 0,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      },
      '&[data-nobody]': { color: theme.palette.text.secondary },
      '& > svg': {
        flexShrink: 0,
        marginLeft: '-4px',
        fontSize: 17,
        color: theme.palette.text.secondary,
      },
    },
    '& button.g-who': { padding: '0 8px 0 4px' },
    '& button.g-who:hover': {
      backgroundColor: alpha(giTokens.parchment, 0.07),
    },
  }) as const

/** Worked out once a theme: a list renders hundreds of cards */
export function oncePerTheme(styles: (theme: Theme) => object) {
  const known = new WeakMap<Theme, SerializedStyles>()
  return ({ theme }: { theme: Theme }) => {
    let made = known.get(theme)
    if (!made) known.set(theme, (made = css(styles(theme) as never)))
    return made
  }
}

/**
 * A piece's card in a list: `g-body` (all about it: its picture and stats, then its set), and
 * `g-bar` (its wearer and its buttons)
 */
export const GearCardRoot = styled('div')(oncePerTheme(gearCardStyles))

/** All about it: one button when a click on it does something */
export function GearCardBody({
  onClick,
  children,
}: {
  onClick?: () => void
  children: ReactNode
}) {
  return onClick ? (
    <button type="button" className="g-body" onClick={onClick}>
      {children}
    </button>
  ) : (
    <div className="g-body">{children}</div>
  )
}
