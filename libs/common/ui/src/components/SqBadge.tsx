import type { Palette, PaletteColor } from '@mui/material'
import { getLuminance, styled } from '@mui/material/styles'
import type { HTMLAttributes } from 'react'

interface ColorTextProps extends HTMLAttributes<HTMLSpanElement> {
  color?: keyof Palette
}

/**
 * A small label: its colour as text on a tint of it (opaque, so it reads over art too). A dark
 * colour (the greys) stays solid, its text light.
 */
export const SqBadge = styled('span', {
  name: 'SqBadge',
  slot: 'Root',
})<ColorTextProps>(({ theme, color = 'primary' }) => {
  const palette = theme.palette[color] as PaletteColor | undefined
  const main = palette?.main
  const solid = !main || getLuminance(main) < 0.08
  return {
    display: 'inline-block',
    padding: '.3em .5em',
    lineHeight: 1,
    fontWeight: 600,
    textAlign: 'center',
    whiteSpace: 'nowrap',
    verticalAlign: 'baseline',
    borderRadius: '.4em',
    backgroundColor: solid
      ? main
      : `color-mix(in srgb, ${main} 18%, ${theme.palette.background.paper})`,
    color: solid ? palette?.contrastText : (palette?.light ?? main),
  }
})
