import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import { ascensionMaxLevel, maxLevel } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { TILE } from '@genshin-optimizer/gi/ui'
import { alpha, Box, type Theme } from '@mui/material'
import { Fragment, type ReactNode } from 'react'
import { numSx } from './ui'

/** Each constellation's color, C1 to C5 (C6 is a gradient of its own) */
const CONS_COLORS = ['#8eea83', '#27bbe4', '#7aa7d9', '#9b8cff', '#de79f0']
const C6 = ['#de79f0', '#ff8fb1'] as const

/**
 * A member's constellation as a badge that grows with it: C0 a faint outline, C1 to C5 each its
 * own color, deeper as it rises, C6 solid and glowing
 */
export function ConsBadge({ value }: { value: number }) {
  const color = CONS_COLORS[Math.min(4, Math.max(0, value - 1))]
  return (
    <Box
      component="span"
      sx={{
        ...badgeBaseSx,
        minWidth: 26,
        justifyContent: 'center',
        fontWeight: 700,
        ...(value <= 0
          ? {
              color: 'text.secondary',
              boxShadow: `inset 0 0 0 1px ${alpha(giTokens.parchment, 0.18)}`,
            }
          : value >= 6
            ? {
                color: '#1a1020',
                fontWeight: 800,
                background: `linear-gradient(135deg, ${C6[0]}, ${C6[1]})`,
                boxShadow: `0 0 14px -2px ${alpha(C6[0], 0.55)}`,
              }
            : {
                color,
                bgcolor: alpha(color, 0.1 + value * 0.035),
                boxShadow: `inset 0 0 0 1px ${alpha(color, 0.35 + value * 0.07)}`,
              }),
      }}
    >
      C{value}
    </Box>
  )
}

/** A member's level, and the most its ascension allows (its own or its TC build's) */
export function memberLevel(
  database: ArtCharDatabase,
  { characterKey, isTc, loadoutDatum }: TeamOptMember
) {
  const character = isTc
    ? database.buildTcs.get(loadoutDatum.buildTcId)?.character
    : database.chars.get(characterKey)
  if (typeof character?.level !== 'number') return undefined
  return {
    level: character.level,
    cap: ascensionMaxLevel[character.ascension] ?? maxLevel,
  }
}

/**
 * A member's level as a badge: quiet at the level cap, amber below it and red below 80, so a
 * picture of the result shows at a glance who is not built to the cap
 */
export function LevelBadge({
  level,
  prefix,
}: {
  level: number
  /** The level's short label ("Lv.") */
  prefix: string
}) {
  return (
    <Box
      component="span"
      sx={(theme) => {
        const tone =
          level >= maxLevel
            ? undefined
            : level >= 80
              ? theme.palette.warning.main
              : theme.palette.error.main
        return {
          ...badgeBaseSx,
          gap: 0.375,
          ...(tone
            ? {
                color: tone,
                fontWeight: 700,
                bgcolor: alpha(tone, 0.12),
                boxShadow: `inset 0 0 0 1px ${alpha(tone, 0.45)}`,
              }
            : {
                color: 'text.primary',
                bgcolor: alpha(giTokens.parchment, 0.07),
                boxShadow: `inset 0 0 0 1px ${alpha(giTokens.parchment, 0.16)}`,
              }),
        }
      }}
    >
      <Box component="span" sx={{ fontWeight: 500, opacity: 0.72 }}>
        {prefix}
      </Box>
      {level}
    </Box>
  )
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

/**
 * A member's talent levels (Normal Attack · Skill · Burst) as one badge, a level its constellations
 * raise in the info color, as the character card shows it
 */
export function TalentBadge({
  levels,
}: {
  levels: readonly { talent: string; level: number; boosted: boolean }[]
}) {
  return (
    <Box
      component="span"
      sx={{
        ...badgeBaseSx,
        gap: 0.5,
        color: 'text.primary',
        bgcolor: alpha(giTokens.parchment, 0.07),
        boxShadow: `inset 0 0 0 1px ${alpha(giTokens.parchment, 0.16)}`,
      }}
    >
      {levels.map(({ talent, level, boosted }, i) => (
        <Fragment key={talent}>
          {i > 0 && (
            <Box component="span" aria-hidden sx={{ color: 'text.secondary' }}>
              ·
            </Box>
          )}
          <Box
            component="span"
            sx={boosted ? { color: 'info.main', fontWeight: 700 } : undefined}
          >
            {level}
          </Box>
        </Fragment>
      ))}
    </Box>
  )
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

const badgeBaseSx = {
  display: 'inline-flex',
  alignItems: 'center',
  flexShrink: 0,
  height: 20,
  px: 0.75,
  borderRadius: 999,
  fontSize: 11.5,
  fontWeight: 600,
  lineHeight: 1,
  whiteSpace: 'nowrap',
  ...numSx,
} as const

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
