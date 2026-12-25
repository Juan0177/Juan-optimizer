import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { alpha, Box, type Theme, useTheme } from '@mui/material'
import { useState } from 'react'
import { MemberAvatar } from './MemberAvatar'
import { DrawnCheck, ease, reducedMotion } from './motion'

/** `found`: has a build, and may still get a better one */
export type RunMemberState = 'pending' | 'current' | 'found' | 'done' | 'off'

export interface RunMemberView {
  characterKey: CharacterKey
  state: RunMemberState
  /** Its turn, whatever its state (a `current` one always is) */
  turn?: boolean
}

/** A member's element's colour */
export function elementColor(theme: Theme, characterKey: CharacterKey) {
  const element = getCharEle(characterKey) as keyof Theme['palette']
  const color = theme.palette[element] as { main?: string } | undefined
  return color?.main ?? giTokens.parchment
}

/** An element's colour (a run's beam and rings take the searched member's) */
export function useElementColor(characterKey: CharacterKey | undefined) {
  const theme = useTheme()
  return characterKey ? elementColor(theme, characterKey) : giTokens.parchment
}

const GLOW_SHAPE =
  'radial-gradient(90% 160% at 0% 50%, #000, rgba(0, 0, 0, 0) 60%)'

/**
 * The searched member's colour, glowing in from the bar's edge as the last one's goes out (their
 * opacity alone: a colour that changes would be drawn on every frame of a run)
 */
export function RunGlow({ color }: { color: string }) {
  const [glow, setGlow] = useState<{ color: string; last?: string }>({ color })
  if (glow.color !== color) setGlow({ color, last: glow.color })
  return (
    <>
      {[glow.last, color].map(
        (tone, i) =>
          tone && (
            <Box
              key={`${tone}${i}`}
              aria-hidden
              sx={{
                position: 'absolute',
                inset: 0,
                zIndex: -1,
                pointerEvents: 'none',
                WebkitMask: GLOW_SHAPE,
                mask: GLOW_SHAPE,
                bgcolor: alpha(tone, 0.13),
                '@keyframes runGlowIn': { from: { opacity: 0 } },
                '@keyframes runGlowOut': { to: { opacity: 0 } },
                animation: `${i ? 'runGlowIn' : 'runGlowOut'} .6s ease both`,
                [reducedMotion]: i
                  ? { animation: 'none' }
                  : { display: 'none' },
              }}
            />
          )
      )}
    </>
  )
}

/**
 * The members of a run: the one being searched rides a turning ring of its element's colour, the
 * ones done get a check, those without a build yet wait dimmed
 */
export function RunMembers({
  members,
  size = 26,
}: {
  members: RunMemberView[]
  size?: number
}) {
  return (
    <Box sx={{ display: 'flex', gap: 0.75, flexShrink: 0 }} aria-hidden>
      {members.map((member) => (
        <RunMember key={member.characterKey} {...member} size={size} />
      ))}
    </Box>
  )
}

function RunMember({
  characterKey,
  state,
  turn,
  size,
}: RunMemberView & { size: number }) {
  const color = useElementColor(characterKey)
  const current = state === 'current' || !!turn
  return (
    <Box
      sx={{
        position: 'relative',
        display: 'flex',
        borderRadius: '50%',
        opacity: state === 'pending' ? 0.45 : state === 'off' ? 0.3 : 1,
        filter:
          state === 'off'
            ? 'grayscale(1)'
            : state === 'pending'
              ? 'saturate(.55)'
              : 'none',
        transform: current ? 'scale(1.1)' : 'none',
        transition: `opacity .3s, filter .3s, transform .35s ${ease.spring}`,
        [reducedMotion]: { transition: 'none' },
        // the turning ring around the one being searched
        '&::before': {
          content: '""',
          position: 'absolute',
          inset: -3,
          borderRadius: '50%',
          opacity: current ? 1 : 0,
          transition: 'opacity .3s',
          background: `conic-gradient(from 0deg, ${alpha(color, 0)} 0deg, ${color} 300deg, ${alpha(color, 0)} 360deg)`,
          WebkitMask:
            'radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1.5px))',
          mask: 'radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1.5px))',
          animation: current ? 'runMemberTurn 1.1s linear infinite' : 'none',
          [reducedMotion]: { animation: 'none' },
        },
        '&::after': {
          content: '""',
          position: 'absolute',
          inset: -6,
          borderRadius: '50%',
          pointerEvents: 'none',
          opacity: current ? 1 : 0,
          transition: 'opacity .3s',
          boxShadow: `0 0 14px ${alpha(color, 0.45)}`,
        },
        '@keyframes runMemberTurn': { to: { transform: 'rotate(360deg)' } },
      }}
    >
      <MemberAvatar characterKey={characterKey} size={size} />
      {state === 'done' && (
        <Box
          sx={{
            position: 'absolute',
            right: -4,
            bottom: -4,
            display: 'flex',
            borderRadius: '50%',
            bgcolor: giTokens.panelRaised,
          }}
        >
          <DrawnCheck size={13} />
        </Box>
      )}
    </Box>
  )
}
