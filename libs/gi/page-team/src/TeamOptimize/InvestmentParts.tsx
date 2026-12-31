import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import {
  bentoActionTileSx,
  bentoTileInSx,
  bentoTileSx,
  CharacterName,
  MemberArt,
  TILE,
} from '@genshin-optimizer/gi/ui'
import {
  alpha,
  Box,
  ButtonBase,
  LinearProgress,
  Skeleton,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  focusSx,
  hairline,
  numSx,
  quickSx,
  smallLabelSx,
  tokens,
  type,
} from './ui'

const BUDGET_PRESETS = [1, 2, 3, 4, 6] as const

/** How many pulls the comparison goes to: on the page, and over its picture */
export function PullBudget({
  value,
  room,
  disabled,
  onPick,
}: {
  /** absent: none of them (what is shown is of other settings) */
  value: number | 'all' | undefined
  /** every upgrade there is to pull */
  room: number
  disabled: boolean
  onPick: (budget: number | 'all') => void
}) {
  const { t } = useTranslation('page_team')
  if (room <= 0) return null
  const option = (budget: number | 'all', label: string, active: boolean) => (
    <ButtonBase
      key={budget}
      disabled={disabled}
      onClick={() => onPick(budget)}
      sx={{
        minWidth: 32,
        height: 28,
        px: budget === 'all' ? 1 : 0.875,
        borderRadius: 1,
        fontSize: 12.5,
        fontWeight: active ? 700 : 550,
        ...numSx,
        ...quickSx,
        ...focusSx,
        color: active ? giTokens.goldLight : 'text.secondary',
        bgcolor: active ? alpha(tokens.gold, 0.18) : 'transparent',
        '&:hover': {
          color: active ? giTokens.goldLight : 'text.primary',
          bgcolor: active
            ? alpha(tokens.gold, 0.22)
            : alpha(giTokens.parchment, 0.06),
        },
      }}
    >
      {label}
    </ButtonBase>
  )
  return (
    <Box
      role="group"
      aria-label={t('teamOpt.invest.budgetLabel', 'Pull budget')}
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        p: '2px',
        borderRadius: tokens.radius.control,
        bgcolor: tokens.inset,
        border: hairline,
      }}
    >
      <Typography
        component="span"
        sx={{
          fontSize: 11.5,
          fontWeight: 600,
          color: 'text.secondary',
          px: 1,
          display: { xs: 'none', sm: 'inline' },
        }}
      >
        {t('teamOpt.invest.pullsLabel', 'Pulls')}
      </Typography>
      {BUDGET_PRESETS.filter((b) => b <= room).map((b) =>
        option(b, `+${b}`, value === b)
      )}
      {room > 6 &&
        option(
          'all',
          t('teamOpt.invest.allShort', 'All'),
          value === 'all' || value === room
        )}
    </Box>
  )
}

/** Before a comparison: what it finds, its settings and start, the members it is for */
export function InvestmentStart({
  label,
  headline,
  actions,
  members,
  children,
}: {
  label: string
  headline: string
  actions: ReactNode
  members: LineupMember[]
  children?: ReactNode
}) {
  return (
    <Box
      sx={{
        ...bentoTileSx,
        ...bentoTileInSx,
        overflow: 'hidden',
        p: { xs: 2, sm: 2.5 },
        display: 'grid',
        gap: { xs: 2, md: 3 },
        gridTemplateColumns: {
          xs: 'minmax(0, 1fr)',
          md: 'minmax(0, 1fr) auto',
        },
        alignItems: 'center',
        backgroundImage: `radial-gradient(480px 220px at 0% 0%, ${alpha(giTokens.parchment, 0.06)}, transparent 70%)`,
      }}
    >
      <Box sx={{ minWidth: 0 }}>
        <Typography component="span" sx={smallLabelSx}>
          {label}
        </Typography>
        <Typography
          sx={{
            mt: 0.75,
            fontSize: { xs: 19, sm: 22 },
            fontWeight: 700,
            letterSpacing: '-0.02em',
            lineHeight: 1.2,
          }}
        >
          {headline}
        </Typography>
        {children}
        <Box
          sx={{
            mt: 2,
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 1.25,
          }}
        >
          {actions}
        </Box>
      </Box>
      <InvestLineup members={members} />
    </Box>
  )
}

/** How far a comparison is; `isFirst`: with nothing to show under it yet */
export function InvestmentProgress({
  text,
  percent,
  isFirst,
}: {
  text: string
  percent: number
  isFirst: boolean
}) {
  return (
    <>
      <Box role="status" aria-live="polite" sx={{ display: 'grid', gap: 0.75 }}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
          }}
        >
          <Typography
            sx={{ fontSize: 13, fontWeight: 550, color: giTokens.goldLight }}
          >
            {text}
          </Typography>
          <Typography sx={{ ...type.label, ...numSx }}>
            {Math.round(percent)}%
          </Typography>
        </Box>
        <LinearProgress
          variant="determinate"
          value={percent}
          sx={{
            height: 3,
            borderRadius: 1,
            bgcolor: alpha(tokens.gold, 0.14),
            '& .MuiLinearProgress-bar': {
              bgcolor: tokens.gold,
              borderRadius: 1,
            },
          }}
        />
      </Box>
      {isFirst && (
        <Box sx={{ mt: 2, display: 'grid', gap: 1 }}>
          {[0, 1, 2].map((i) => (
            <Skeleton
              key={i}
              variant="rounded"
              height={46}
              sx={{
                borderRadius: tokens.radius.control,
                bgcolor: alpha(giTokens.parchment, 0.05),
              }}
            />
          ))}
        </Box>
      )}
    </>
  )
}

export type LineupMember = {
  characterKey: CharacterKey
  constellation: number
  included: boolean
}

/**
 * The team as portraits beside the idle card's headline: their constellation now; the members
 * the comparison leaves out (no room, or not ticked in Options) dimmed
 */
function InvestLineup({ members }: { members: LineupMember[] }) {
  const { gender } = useDBMeta()
  return (
    <Box
      aria-hidden
      sx={{
        display: 'grid',
        gridTemplateColumns: `repeat(${members.length}, minmax(0, 1fr))`,
        gap: 1,
        width: { xs: '100%', md: 92 * members.length },
      }}
    >
      {members.map(({ characterKey, constellation, included }, i) => (
        <Box
          key={characterKey}
          sx={(theme) => ({
            ...bentoActionTileSx(theme, false, 80 + i * 70),
            borderRadius: '12px',
            height: { xs: 96, sm: 116 },
            cursor: 'default',
            opacity: included ? 1 : 0.4,
            filter: included ? undefined : 'grayscale(.8)',
            '&:active': { transform: 'none' },
          })}
        >
          <MemberArt
            characterKey={characterKey}
            zoom={5.2}
            byHeight
            anchorX={0.5}
            anchorY={0.4}
            sizes="600px"
            className="member-art"
          />
          <Box
            sx={{
              position: 'absolute',
              inset: 0,
              background: `linear-gradient(180deg, transparent 40%, ${alpha(TILE, 0.92)} 100%)`,
            }}
          />
          <Box
            sx={{
              position: 'absolute',
              left: 8,
              right: 8,
              bottom: 6,
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: { xs: 'center', sm: 'space-between' },
              gap: 0.5,
            }}
          >
            <Typography
              noWrap
              sx={{
                display: { xs: 'none', sm: 'block' },
                fontSize: 11.5,
                fontWeight: 600,
                minWidth: 0,
              }}
            >
              <CharacterName characterKey={characterKey} gender={gender} />
            </Typography>
            <Typography
              sx={{
                fontSize: 11.5,
                fontWeight: 700,
                color: 'text.secondary',
                ...numSx,
              }}
            >
              C{constellation}
            </Typography>
          </Box>
        </Box>
      ))}
    </Box>
  )
}
