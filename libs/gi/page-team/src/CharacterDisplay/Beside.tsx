import type { SxProps, Theme } from '@mui/material'
import { Box } from '@mui/material'
import type { ReactNode } from 'react'
import { useEffect, useRef } from 'react'

/**
 * A column beside a tab's main one that stays in view from `lg`: a short one at the top of the
 * screen, one taller than the screen once its end is in view. It can go on scrolling with the
 * page, so none of it is ever out of reach.
 */
export function Beside({
  children,
  sx,
}: {
  children: ReactNode
  sx?: SxProps<Theme>
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(() =>
      el.style.setProperty('--beside-height', `${el.offsetHeight}px`)
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return (
    <Box
      ref={ref}
      sx={[
        {
          position: { lg: 'sticky' },
          top: 'min(calc(var(--site-header, 57px) + 12px), calc(100vh - var(--beside-height, 100vh) - 12px))',
          alignSelf: 'start',
          minWidth: 0,
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {children}
    </Box>
  )
}
