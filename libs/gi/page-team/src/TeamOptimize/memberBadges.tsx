import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import { memberCharacter } from '@genshin-optimizer/engine/team'
import { ascensionMaxLevel, maxLevel } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { badgeBaseSx, TILE } from '@genshin-optimizer/gi/ui'
import { alpha, Box, type Theme } from '@mui/material'
import type { ReactNode } from 'react'

export { ConsBadge, LevelBadge, TalentBadge } from '@genshin-optimizer/gi/ui'

/** The level of every member in KQM's builds */
export const KQM_LEVEL = 90

/** A member's level, and the most its ascension allows (its own or its TC build's) */
export function memberLevel(database: ArtCharDatabase, member: TeamOptMember) {
  const character = memberCharacter(database, member)
  if (typeof character?.level !== 'number') return undefined
  return {
    level: character.level,
    cap: ascensionMaxLevel[character.ascension] ?? maxLevel,
  }
}

/** The Energy Recharge pill's look: neutral, short of its requirement (amber), or none needed */
export function erPillSx(theme: Theme, state: 'met' | 'short' | 'none') {
  return {
    ...badgeBaseSx,
    gap: 0.375,
    cursor: 'help',
    '& svg': { fontSize: 12, flexShrink: 0 },
    ...(state === 'short'
      ? {
          color: theme.palette.warning.main,
          bgcolor: alpha(theme.palette.warning.main, 0.14),
          boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.warning.main, 0.5)}`,
        }
      : state === 'met'
        ? {
            color: 'text.primary',
            bgcolor: alpha(giTokens.parchment, 0.07),
            boxShadow: `inset 0 0 0 1px ${alpha(giTokens.parchment, 0.16)}`,
            '& svg': { fontSize: 12, flexShrink: 0, opacity: 0.75 },
          }
        : {
            color: 'text.secondary',
            boxShadow: `inset 0 0 0 1px ${alpha(giTokens.parchment, 0.1)}`,
          }),
  } as const
}

/** A quiet word beside the badges (TC, Kept) */
export function TagText({ children }: { children: ReactNode }) {
  return (
    <Box
      component="span"
      sx={{ fontSize: 12, fontWeight: 500, color: 'text.secondary' }}
    >
      {children}
    </Box>
  )
}

/** The corner dot on a piece new to a member's build (comparing with what it has equipped) */
export function NewDot() {
  return (
    <Box
      aria-hidden
      sx={{
        position: 'absolute',
        top: 3,
        right: 3,
        zIndex: 2,
        width: 9,
        height: 9,
        borderRadius: '50%',
        bgcolor: giTokens.signal,
        boxShadow: `0 0 0 2px ${TILE}`,
        pointerEvents: 'none',
      }}
    />
  )
}
