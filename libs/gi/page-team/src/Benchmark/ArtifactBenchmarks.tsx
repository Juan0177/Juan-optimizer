import { InfoTooltipInline } from '@genshin-optimizer/common/ui'
import { getUnitStr } from '@genshin-optimizer/common/util'
import { giTokens } from '@genshin-optimizer/gi/theme'
import {
  type GearRating,
  GearRatingContext,
  type GearRatingContextObj,
  ratedFor,
  ratingName,
  ratingTiers,
  rollsText,
  StatRolls,
  shareText,
  statName,
} from '@genshin-optimizer/gi/ui'
import { artFigureText } from '@genshin-optimizer/gi/util'
import type { SxProps, Theme } from '@mui/material'
import { alpha, Box, Skeleton, Tooltip, Typography } from '@mui/material'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { kqmStandardDetail, kqmStandardName } from '../TeamOptimize/KqmStandard'
import { insetSx, numSx, tokens, type } from '../TeamOptimize/ui'
import { rollsOver } from './rating'

const WIDE = '@container (min-width: 880px)'
const ROOMY = '@container (min-width: 560px)'

/**
 * How good a member's artifacts are: the tier their useful rolls reach, each tier as a step on the
 * way to Top, and KQM Standards beside them. Nothing for a member there is nothing to rate for.
 */
export function ArtifactBenchmarks({
  gear,
  perStat = true,
  sx,
}: {
  gear: Parameters<GearRatingContextObj['rate']>[0]
  /** The useful rolls of each stat beside the title */
  perStat?: boolean
  sx?: SxProps<Theme>
}) {
  const { t } = useTranslation('page_team')
  const context = useContext(GearRatingContext)
  if (context === null) return null
  const rating = context?.counts.size ? context.rate(gear) : undefined
  return (
    <Box
      component="section"
      sx={[
        { containerType: 'inline-size' },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          columnGap: 2,
          rowGap: 0.5,
          minHeight: 20,
        }}
      >
        <Typography
          component="h3"
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            fontSize: 13.5,
            fontWeight: 650,
          }}
        >
          {t('artifactBenchmarks.title')}
          <InfoTooltipInline
            title={
              <>
                {context && <Box>{ratedFor(t, context.by)}.</Box>}
                {t(
                  'artifactBenchmarks.how',
                  'Counts the rolls in stats that matter, as average 5★ rolls, against what five artifacts of each tier have with these main stats. 4★ pieces are held to 4★ rolls.'
                )}
                {context &&
                  Object.entries(context.limits).map(([key, most]) => (
                    <Box key={key}>
                      {t('artifactBenchmarks.upTo', {
                        defaultValue:
                          '{{stat}} counts up to the {{value}} its requirement needs.',
                        stat: statName(key),
                        value: `${artFigureText(most, getUnitStr(key))}${getUnitStr(key)}`,
                      })}
                    </Box>
                  ))}
              </>
            }
          />
        </Typography>
        {perStat && !!rating?.equipped && (
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              columnGap: 1.5,
              rowGap: 0.25,
              fontSize: 12.5,
              color: 'text.secondary',
            }}
          >
            <StatRolls rating={rating} />
          </Box>
        )}
      </Box>
      {!context ? (
        <Skeleton
          variant="rounded"
          sx={{
            mt: 1,
            borderRadius: tokens.radius.inset,
            height: 126,
            [WIDE]: { height: 63 },
          }}
        />
      ) : !rating ? (
        <Typography sx={{ ...type.label, mt: 0.5 }}>
          {context.by === 'target'
            ? t('artifactBenchmarks.noUsefulStats')
            : t(
                'artifactBenchmarks.nothingCounts',
                'No substat of its artifacts changes the rotation’s damage.'
              )}
        </Typography>
      ) : !rating.equipped ? (
        <Typography sx={{ ...type.label, mt: 0.5 }}>
          {t(
            'artifactBenchmarks.noneYet',
            'Equip artifacts to see how good their rolls are.'
          )}
        </Typography>
      ) : (
        <Standards rating={rating} />
      )}
    </Box>
  )
}

function Standards({ rating }: { rating: GearRating }) {
  const { t } = useTranslation('page_team')
  const { rolls, level, standards, equipped } = rating
  const next = ratingTiers[level]
  return (
    <Box
      sx={{
        display: 'grid',
        gap: 1,
        mt: 1,
        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
        gridTemplateAreas: '"rating kqms" "tiers tiers"',
        [WIDE]: {
          gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 3.6fr) minmax(0, 1fr)',
          gridTemplateAreas: '"rating tiers kqms"',
        },
      }}
    >
      <Box
        sx={{
          gridArea: 'rating',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          minWidth: 0,
          px: 1.5,
          py: 1,
          borderRadius: tokens.radius.inset,
          bgcolor: alpha(giTokens.signal, 0.07),
          boxShadow: `inset 0 0 0 1px ${alpha(giTokens.signal, 0.22)}`,
          ...(!level && {
            bgcolor: tokens.raised,
            boxShadow: `inset 0 0 0 1px ${tokens.hairlineStrong}`,
          }),
        }}
      >
        <Typography
          noWrap
          sx={{
            fontSize: 17,
            fontWeight: 700,
            letterSpacing: '-0.015em',
            lineHeight: 1.25,
          }}
        >
          {ratingName(t, level)}
        </Typography>
        <Typography component="div" sx={partsSx}>
          <span>
            {t('gearRating.useful', {
              defaultValue: '{{rolls}} useful rolls',
              rolls: rollsText(rolls),
            })}
          </span>
          {equipped < 5 ? (
            <span>{t('artifactBenchmarks.pieces', { equipped })}</span>
          ) : (
            next && (
              <span>
                {t('artifactBenchmarks.toNext', {
                  defaultValue: '{{rolls}} to {{tier}}',
                  rolls: rollsText(
                    Math.max(0, -rollsOver(rolls, standards[next]))
                  ),
                  tier: kqmStandardName(t, next),
                })}
              </span>
            )
          )}
        </Typography>
      </Box>
      <Box
        sx={{
          ...insetSx,
          gridArea: 'tiers',
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          columnGap: { xs: 0.75, sm: 1.25 },
          px: { xs: 1, sm: 1.25 },
          py: 1,
        }}
      >
        {ratingTiers.map((tier, i) => {
          const from = i ? standards[ratingTiers[i - 1]] : 0
          return (
            <Standard
              key={tier}
              standard={tier}
              rolls={rolls}
              baseline={standards[tier]}
              // (each step from the tier before it: together, the way to Top)
              progress={(rolls - from) / (standards[tier] - from)}
              narrow
            />
          )
        })}
      </Box>
      <Box
        sx={{
          ...insetSx,
          gridArea: 'kqms',
          minWidth: 0,
          px: { xs: 1, sm: 1.25 },
          py: 1,
        }}
      >
        <Standard
          standard="kqms"
          rolls={rolls}
          baseline={standards.kqms}
          progress={rolls / standards.kqms}
        />
      </Box>
    </Box>
  )
}

/** Parts with a dot between those on one line (clipped where a line starts) */
const partsSx = {
  ...type.label,
  ...numSx,
  color: 'text.secondary',
  display: 'flex',
  flexWrap: 'wrap',
  mt: 0.25,
  ml: '-12px',
  clipPath: 'inset(0 0 0 12px)',
  '& > span': { whiteSpace: 'nowrap' },
  '& > span::before': {
    content: '"·"',
    display: 'inline-block',
    width: '12px',
    textAlign: 'center',
  },
} as const

/** A standard: how far on the way to it, its share reached, and the rolls over or short of it */
function Standard({
  standard,
  rolls,
  baseline,
  progress,
  narrow,
}: {
  standard: Parameters<typeof kqmStandardName>[1]
  rolls: number
  baseline: number
  progress: number
  /** Its name above its share, but in a roomy panel: beside others, all the same */
  narrow?: boolean
}) {
  const { t } = useTranslation('page_team')
  const over = rollsOver(rolls, baseline)
  const met = over >= 0
  const share = met ? 1 : Math.max(0, Math.min(1, progress || 0))
  const count = Math.abs(over)
  const figure = rollsText(count)
  return (
    <Tooltip arrow describeChild title={kqmStandardDetail(t, standard)}>
      <Box sx={{ minWidth: 0, cursor: 'default' }}>
        <Box
          sx={{
            height: 4,
            borderRadius: '2px',
            overflow: 'hidden',
            bgcolor: alpha(giTokens.parchment, 0.12),
          }}
        >
          <Box
            sx={{
              height: '100%',
              borderRadius: 'inherit',
              bgcolor: met ? giTokens.signal : alpha(giTokens.parchment, 0.6),
              transformOrigin: 'left',
              transform: `scaleX(${share})`,
              transition: `transform .35s ${tokens.ease}, background-color .2s`,
              '@media (prefers-reduced-motion: reduce)': {
                transition: 'none',
              },
            }}
          />
        </Box>
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            columnGap: 0.5,
            mt: 0.75,
            fontSize: 12.5,
            lineHeight: 1.35,
            ...numSx,
            ...(narrow && {
              flexDirection: 'column',
              [ROOMY]: { flexDirection: 'row' },
            }),
          }}
        >
          <Box
            component="span"
            sx={{ whiteSpace: 'nowrap', color: 'text.secondary' }}
          >
            {kqmStandardName(t, standard)}
          </Box>
          <Box
            component="span"
            sx={{
              fontSize: 13.5,
              fontWeight: 700,
              color: met ? 'success.main' : 'text.primary',
            }}
          >
            {shareText(baseline ? rolls / baseline : 0)}
          </Box>
        </Box>
        <Typography
          noWrap
          sx={{ ...type.label, ...numSx, fontSize: 12, fontWeight: 450 }}
        >
          <Box
            component="span"
            sx={{ display: 'none', [ROOMY]: { display: 'inline' } }}
          >
            {!count
              ? t('artifactBenchmarks.met')
              : met
                ? t('artifactBenchmarks.above', { count, rolls: figure })
                : t('artifactBenchmarks.short', { count, rolls: figure })}
          </Box>
          <Box
            component="span"
            aria-hidden
            sx={{ [ROOMY]: { display: 'none' } }}
          >
            {!count ? '±' : met ? '+' : '−'}
            {figure}
          </Box>
        </Typography>
      </Box>
    </Tooltip>
  )
}
