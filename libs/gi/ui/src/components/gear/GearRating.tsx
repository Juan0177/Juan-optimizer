import { BootstrapTooltip } from '@genshin-optimizer/common/ui'
import type { SubstatKey } from '@genshin-optimizer/gi/consts'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import { giTokens } from '@genshin-optimizer/gi/theme'
import type { SxProps, Theme } from '@mui/material'
import { alpha, Box, Skeleton } from '@mui/material'
import type { TFunction } from 'i18next'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import {
  type GearRating,
  GearRatingContext,
  type GearRatingContextObj,
  type RatingTier,
  ratingTiers,
} from '../../context'
import { mainStatCaption } from '../../util'
import { rowStatName } from './GearParts'

/** A tier's name (of `page_team`) */
export function ratingTierName(t: TFunction, tier: RatingTier) {
  switch (tier) {
    case 'casual':
      return t('teamOpt.kqm.tierCasual', 'Casual')
    case 'good':
      return t('teamOpt.kqm.tierGood', 'Good')
    case 'great':
      return t('teamOpt.kqm.tierGreat', 'Great')
    default:
      return t('teamOpt.kqm.tierTop', 'Top')
  }
}
/** The highest tier reached */
export const ratingName = (t: TFunction, level: number) =>
  level
    ? ratingTierName(t, ratingTiers[level - 1])
    : t('gearRating.below', 'Below Casual')

/** One decimal, as every figure of a rating is shown */
export const rollsText = (rolls: number) => rolls.toFixed(1)
/** `share` as a percentage, 1 being 100% */
export const shareText = (share: number) => `${(share * 100).toFixed(1)}%`

/** What the rolls count for */
export function ratedFor(t: TFunction, by: GearRatingContextObj['by']) {
  switch (by) {
    case 'target':
      return t('gearRating.forTarget', 'For its optimization target')
    case 'member':
      return t('gearRating.forMember', 'For its own hits in the rotation')
    case 'assumed':
      return t(
        'gearRating.forAssumed',
        'For the team’s damage in a standard rotation'
      )
    default:
      return t('gearRating.forTeam', 'For the team’s damage in the rotation')
  }
}

/** The tiers as four steps of a line, lit up to the one reached */
export function RatingSteps({
  level,
  className = 'g-steps',
  sx,
}: {
  level: number
  className?: string
  sx?: SxProps<Theme>
}) {
  return (
    <Box
      component="span"
      aria-hidden
      className={className}
      sx={[ratingStepsSx, ...(Array.isArray(sx) ? sx : [sx])]}
    >
      {ratingTiers.map((tier, i) => (
        <i key={tier} data-on={i < level || undefined} />
      ))}
    </Box>
  )
}
const ratingStepsSx = {
  display: 'flex',
  gap: '3px',
  flexShrink: 0,
  '& i': {
    flex: 1,
    height: '3px',
    borderRadius: '2px',
    backgroundColor: alpha(giTokens.parchment, 0.14),
    transition: 'background-color .2s',
    '&[data-on]': { backgroundColor: giTokens.signal },
  },
} as const

/** A stat that counts and its rolls, by its icon */
export function StatRolls({ rating }: { rating: GearRating }) {
  const { t } = useTranslation('page_team')
  return rating.byStat
    .filter(({ rolls }) => rolls >= 0.05)
    .map(({ key, rolls }) => (
      <Box
        key={key}
        component="span"
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 0.5,
          whiteSpace: 'nowrap',
          '& svg': { fontSize: 14 },
        }}
      >
        <StatIcon statKey={key} iconProps={{ fontSize: 'inherit' }} />
        {statRollName(key, t)}
        <Box
          component="b"
          sx={{ fontWeight: 650, color: 'text.primary', ...numSx }}
        >
          {rollsText(rolls)}
        </Box>
      </Box>
    ))
}
/** ATK% apart from ATK: they are different rolls */
const statRollName = (key: SubstatKey, t: TFunction) =>
  /^(atk|hp|def)_$/.test(key) ? mainStatCaption(key, t) : rowStatName(key, t)
const numSx = { fontVariantNumeric: 'tabular-nums' } as const

/**
 * How good a member's artifacts are, in a line: the tier they reach and their useful rolls, with
 * every standard on hover. `before`: against the artifacts it has now.
 */
export function RatingLine({
  rating,
  by,
  before,
  lossColor = 'error.main',
  sx,
}: {
  /** Undefined: being worked out (its place is kept) */
  rating: GearRating | undefined
  by?: GearRatingContextObj['by']
  before?: GearRating
  /** Of fewer rolls than `before`: as the figures beside it */
  lossColor?: 'error.main' | 'warning.main'
  sx?: SxProps<Theme>
}) {
  const { t } = useTranslation('page_team')
  const rootSx = [
    {
      display: 'inline-flex',
      alignItems: 'center',
      gap: 1,
      minWidth: 0,
      maxWidth: '100%',
      minHeight: 20,
      fontSize: 12.5,
      lineHeight: 1.3,
      whiteSpace: 'nowrap',
      color: 'text.secondary',
      cursor: 'default',
      ...numSx,
    } as const,
    ...(Array.isArray(sx) ? sx : [sx]),
  ]
  if (!rating)
    return (
      <Box component="span" sx={rootSx}>
        <Skeleton variant="text" width={150} />
      </Box>
    )
  const change = before ? rating.rolls - before.rolls : 0
  return (
    <BootstrapTooltip
      placement="top"
      describeChild
      disableInteractive
      title={<RatingDetails rating={rating} by={by} />}
    >
      <Box component="span" sx={rootSx}>
        <RatingSteps level={rating.level} sx={{ width: 48 }} />
        <Box
          component="span"
          sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}
        >
          <Box component="span" sx={{ fontWeight: 650, color: 'text.primary' }}>
            {ratingName(t, rating.level)}
          </Box>
          {' · '}
          {t('gearRating.rolls', {
            defaultValue: '{{rolls}} rolls',
            rolls: rollsText(rating.rolls),
          })}
          {Math.abs(change) >= 0.05 && (
            <Box
              component="span"
              sx={{
                ml: 0.75,
                fontWeight: 650,
                color: change > 0 ? 'success.main' : lossColor,
              }}
            >
              {change > 0 ? '+' : '−'}
              {rollsText(Math.abs(change))}
            </Box>
          )}
        </Box>
      </Box>
    </BootstrapTooltip>
  )
}

/** `RatingLine` of artifacts where their wearer's are rated (`GearRatingContext`) */
export function GearRatingLine({
  arts,
  before,
  lossColor,
  sx,
}: {
  arts: Parameters<GearRatingContextObj['rate']>[0]
  before?: Parameters<GearRatingContextObj['rate']>[0]
  lossColor?: 'error.main' | 'warning.main'
  sx?: SxProps<Theme>
}) {
  const context = useContext(GearRatingContext)
  if (context === null || context?.counts.size === 0) return null
  return (
    <RatingLine
      rating={context?.rate(arts)}
      before={before && context?.rate(before)}
      by={context?.by}
      lossColor={lossColor}
      sx={sx}
    />
  )
}

/** A piece's rolls that count for its wearer, and the tier they reach: under its details */
export function PieceRatingLine({
  art,
}: {
  art: Parameters<GearRatingContextObj['ratePiece']>[0]
}) {
  const { t } = useTranslation('page_team')
  const context = useContext(GearRatingContext)
  if (!context?.counts.size || !art.substats.some(({ key }) => key)) return null
  const { rolls, level } = context.ratePiece(art)
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        mt: 0.25,
        pt: 0.75,
        pb: 0.5,
        borderTop: 1,
        borderColor: 'divider',
        fontSize: '0.8125rem',
        ...numSx,
      }}
    >
      {t('gear.usefulRolls', 'Useful rolls')}
      <RatingSteps level={level} sx={{ width: 48, ml: 'auto' }} />
      <b>{rollsText(rolls)}</b>
    </Box>
  )
}

/** Its rolls against each standard, and in which stats they are */
function RatingDetails({
  rating,
  by,
}: {
  rating: GearRating
  by?: GearRatingContextObj['by']
}) {
  const { t } = useTranslation('page_team')
  const { rolls, standards } = rating
  const rows = [
    {
      key: 'kqms',
      name: t('teamOpt.kqm.standard20', 'KQM Standard'),
      standard: standards.kqms,
    },
    ...ratingTiers.map((tier) => ({
      key: tier,
      name: ratingTierName(t, tier),
      standard: standards[tier],
    })),
  ]
  return (
    <Box sx={{ p: 0.5, minWidth: 220, maxWidth: 300, fontSize: 13 }}>
      <Box sx={{ fontWeight: 650 }}>
        {t('gearRating.useful', {
          defaultValue: '{{rolls}} useful rolls',
          rolls: rollsText(rolls),
        })}
      </Box>
      {by && (
        <Box sx={{ fontSize: 12.5, color: 'text.secondary' }}>
          {ratedFor(t, by)}
        </Box>
      )}
      <Box
        component="span"
        sx={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) auto auto',
          columnGap: 2,
          rowGap: 0.25,
          mt: 1,
          ...numSx,
          '& > *:nth-of-type(3n + 1)': { color: 'text.secondary' },
          '& > *:not(:nth-of-type(3n + 1))': { textAlign: 'right' },
        }}
      >
        {rows.flatMap(({ key, name, standard }) => {
          const ratio = standard ? rolls / standard : 0
          return [
            <span key={key}>{name}</span>,
            <span key={`${key} rolls`}>{rollsText(standard)}</span>,
            <Box
              key={`${key} share`}
              component="span"
              sx={{
                minWidth: 54,
                fontWeight: 650,
                color: ratio >= 0.9995 ? 'success.main' : undefined,
              }}
            >
              {shareText(ratio)}
            </Box>,
          ]
        })}
      </Box>
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          columnGap: 1.5,
          rowGap: 0.25,
          mt: 1,
          color: 'text.secondary',
        }}
      >
        <StatRolls rating={rating} />
      </Box>
    </Box>
  )
}
