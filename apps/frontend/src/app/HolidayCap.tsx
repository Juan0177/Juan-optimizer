import { Box } from '@mui/material'

/**
 * A Santa cap on the logo's orbit during the winter holidays (`isHolidaySeason`). It sits on the
 * ring's upper left, clear of the star; hovering the logo makes it wiggle. Decoration only.
 */
export function HolidayCap() {
  return (
    <Box
      component="svg"
      viewBox="0 0 40 34"
      aria-hidden
      className="holiday-cap"
      sx={{
        position: 'absolute',
        left: -7,
        top: -10,
        width: 22,
        height: 18.7,
        pointerEvents: 'none',
        overflow: 'visible',
        transform: 'rotate(-24deg)',
        transformOrigin: '30% 85%',
        filter: 'drop-shadow(0 1px 1.5px rgba(0, 0, 0, .55))',
        '@keyframes holidayCapWiggle': {
          '0%, 100%': { transform: 'rotate(-24deg)' },
          '30%': { transform: 'rotate(-32deg)' },
          '60%': { transform: 'rotate(-18deg)' },
        },
        '@keyframes holidayPompom': {
          '0%, 100%': { transform: 'none' },
          '40%': { transform: 'translate(1.5px, 2.5px)' },
        },
        '& .holiday-pompom': { transformBox: 'fill-box' },
        '@media (prefers-reduced-motion: no-preference)': {
          'a:hover > * > &': {
            animation: 'holidayCapWiggle .7s cubic-bezier(.34,1.32,.64,1)',
          },
          'a:hover > * > & .holiday-pompom': {
            animation: 'holidayPompom .7s cubic-bezier(.34,1.32,.64,1)',
          },
        },
      }}
    >
      <defs>
        <linearGradient id="holidayCapRed" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e2474b" />
          <stop offset="1" stopColor="#a51f2b" />
        </linearGradient>
      </defs>
      {/* the cap, its tip flopping over to the right */}
      <path
        d="M6 26C7 15 13 5.5 23 3.5C29 2.3 34 5 36.5 10.5C33 8.5 29.5 9 27.5 12C26.5 16 28.5 21.5 33 26Z"
        fill="url(#holidayCapRed)"
      />
      {/* its fold's shade */}
      <path
        d="M27.5 12C29.5 9 33 8.5 36.5 10.5C33.5 9.8 30.5 10.8 28.7 13.6Z"
        fill="#7d1620"
        opacity=".55"
      />
      {/* the fur trim and the pompom */}
      <rect x="2.5" y="23" width="34" height="8.5" rx="4.25" fill="#f3ede2" />
      <rect
        x="4"
        y="24"
        width="31"
        height="2.4"
        rx="1.2"
        fill="#fff"
        opacity=".7"
      />
      <circle
        className="holiday-pompom"
        cx="36.5"
        cy="11.5"
        r="4.6"
        fill="#f3ede2"
      />
    </Box>
  )
}
