import { styled } from '@mui/material'
import { type ComponentPropsWithoutRef, forwardRef } from 'react'

interface ImgIconProps {
  size?: number
  sideMargin?: boolean
}

const blockedForwardProps = [
  'as',
  'classes',
  'ownerState',
  'sideMargin',
  'size',
  'sx',
  'theme',
] as readonly PropertyKey[]

const ImgIconRoot = styled('img', {
  name: 'ImgIcon',
  slot: 'Root',
  shouldForwardProp: (prop) => !blockedForwardProps.includes(prop),
})<ImgIconProps>(({ size = 1, sideMargin = false }) => ({
  display: 'inline-block',
  width: `${size}em`,
  height: `${size}em`,
  marginTop: `${0.5 * (1 - size)}em`,
  marginBottom: `${0.5 * (1 - size)}em`,
  marginLeft: sideMargin ? `${0.5 * (1 - size)}em` : undefined,
  marginRight: sideMargin ? `${0.5 * (1 - size)}em` : undefined,
  verticalAlign: 'text-bottom',
}))

/**
 * An `img` wrapper that automates margin to make sure that the icon is always `1em` tall, no matter what `size` it is.
 * It stands beside its text; one that stands alone needs an `alt`.
 */
export const ImgIcon = forwardRef<
  HTMLImageElement,
  ComponentPropsWithoutRef<typeof ImgIconRoot>
>((props, ref) => <ImgIconRoot ref={ref} alt="" {...props} />)
