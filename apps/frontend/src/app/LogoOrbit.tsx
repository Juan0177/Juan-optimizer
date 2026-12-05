import { useAppBusy } from '@genshin-optimizer/gi/ui'
import { Box } from '@mui/material'

/** The logo's ring (its own path, in its own box), as a mask */
const RING_MASK = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='66 66 380 380'%3E%3Cpath d='M336.3 83.8A190 190 0 1 0 439.53 206.82L397.03 218.21A146 146 0 1 1 317.7 123.68Z'/%3E%3C/svg%3E")`

/**
 * While the app is busy (`useAppBusy`: a page loading, a run), a light orbits the header logo's
 * ring: the ring dims behind a bright head with a soft tail. A layer masked to the ring and turned
 * by a CSS transform, so the compositor runs it even while the page's own work is busy. Placed over
 * the ring of the 22 px logo image (`go_logo.svg`: the ring's box is 18.05 px, 0.7 px down).
 */
export function LogoOrbit() {
  const { visible, running } = useAppBusy()
  return (
    <Box
      aria-hidden
      sx={{
        position: 'absolute',
        left: 0,
        top: '0.7px',
        width: '18.05px',
        height: '18.05px',
        pointerEvents: 'none',
        WebkitMask: `${RING_MASK} center / 100% 100% no-repeat`,
        mask: `${RING_MASK} center / 100% 100% no-repeat`,
        opacity: visible ? 1 : 0,
        transition: 'opacity 450ms ease',
        '&::before': {
          content: '""',
          position: 'absolute',
          inset: 0,
          borderRadius: '50%',
          background:
            'conic-gradient(from 0deg, rgba(8, 8, 10, 0.66) 0deg 150deg, rgba(8, 8, 10, 0) 338deg, rgba(8, 8, 10, 0.66) 343deg)',
          willChange: running ? 'transform' : 'auto',
          animation: 'logoOrbit 1s linear infinite',
          animationPlayState: running ? 'running' : 'paused',
        },
        '@keyframes logoOrbit': { to: { transform: 'rotate(360deg)' } },
        '@media (prefers-reduced-motion: reduce)': { display: 'none' },
      }}
    />
  )
}
