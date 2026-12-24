import type { RarityKey } from '@genshin-optimizer/gi/consts'
import { giTokens } from '@genshin-optimizer/gi/theme'
import type { Theme } from '@mui/material'
import { alpha, styled } from '@mui/material'
import type { ComponentPropsWithoutRef, ReactNode } from 'react'
import { forwardRef } from 'react'
import { oncePerTheme } from './GearCard'

/** The height of a grid's tiles (px) */
export const PICK_TILE_HEIGHT = 76

const Root = styled('button')(
  oncePerTheme((theme: Theme) => ({
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    width: '100%',
    height: '100%',
    margin: 0,
    padding: '0 12px',
    border: 0,
    borderRadius: 12,
    font: 'inherit',
    fontVariantNumeric: 'tabular-nums',
    textAlign: 'left',
    color: 'inherit',
    cursor: 'pointer',
    backgroundColor: giTokens.panelDark,
    boxShadow: `inset 0 0 0 1px ${giTokens.hairline}`,
    transition: 'background-color .12s, box-shadow .12s',
    '&:hover': {
      backgroundColor: alpha(giTokens.parchment, 0.05),
      boxShadow: `inset 0 0 0 1px ${giTokens.hairlineStrong}`,
    },
    '&:focus-visible': {
      outline: `2px solid ${giTokens.gold}`,
      outlineOffset: 1,
    },
    '& .p-pic': {
      flexShrink: 0,
      width: 52,
      height: 52,
      borderRadius: 10,
      overflow: 'hidden',
      '& img': {
        display: 'block',
        width: '100%',
        height: '100%',
        objectFit: 'contain',
      },
    },
    '& .p-text': { flex: 1, minWidth: 0 },
    '& .p-name': {
      display: '-webkit-box',
      WebkitBoxOrient: 'vertical',
      WebkitLineClamp: 2,
      overflow: 'hidden',
      fontSize: 14,
      fontWeight: 650,
      letterSpacing: '-0.005em',
      lineHeight: 1.25,
      color: theme.palette.text.primary,
    },
    '& .p-detail': {
      display: 'flex',
      alignItems: 'center',
      gap: '5px',
      minWidth: 0,
      marginTop: '2px',
      fontSize: 12.5,
      lineHeight: 1.3,
      color: theme.palette.text.secondary,
      '& svg': { fontSize: 13, flexShrink: 0 },
      '& > span': {
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      },
    },
  }))
)

/** A weapon or character of the game, in a grid to press: its picture, its name and a line on it */
export const PickTile = forwardRef<
  HTMLButtonElement,
  {
    picture: string
    rarity: RarityKey
    name: ReactNode
    detail: ReactNode
  } & Omit<ComponentPropsWithoutRef<'button'>, 'name'>
>(function PickTile({ picture, rarity, name, detail, ...props }, ref) {
  return (
    <Root ref={ref} type="button" {...props}>
      <span className={`p-pic grad-${rarity}star`}>
        <img src={picture} alt="" loading="lazy" decoding="async" />
      </span>
      <span className="p-text">
        <span className="p-name">{name}</span>
        <span className="p-detail">{detail}</span>
      </span>
    </Root>
  )
})
