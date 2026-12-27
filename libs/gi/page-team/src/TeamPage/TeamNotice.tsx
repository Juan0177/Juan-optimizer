import { giTokens } from '@genshin-optimizer/gi/theme'
import { Box, Link, Skeleton, Tooltip, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'
import { TeamOptimizeAdvice } from '../CharacterDisplay/Tabs/TabOptimize/Components/TeamOptimizeAdvice'
import { formatGain, formatRateFull } from '../TeamOptimize/format'
import { numSx, smallLabelSx, type } from '../TeamOptimize/ui'

/** What the page's switches count for, the better way to optimize a team, and its DPS now */
export function TeamNotice({
  teamId,
  hasRotation,
  total,
  rotationTime,
  foundDps,
}: {
  teamId: string
  hasRotation: boolean
  /** The rotation's damage with the builds now (undefined: being worked out) */
  total: number | undefined
  rotationTime: number
  /** What Team optimize found for it, better and not in use */
  foundDps: number | undefined
}) {
  const { t } = useTranslation('page_team')
  return (
    <TeamOptimizeAdvice
      severity="warning"
      teamId={teamId}
      title={t(
        'teamPage.switchesTitle',
        'Buff switches here only count on the characters’ own pages'
      )}
      figure={
        hasRotation && (
          <TeamDps
            teamId={teamId}
            total={total}
            rotationTime={rotationTime}
            foundDps={foundDps}
          />
        )
      }
    >
      {t(
        'teamPage.switchesHint',
        'Team DPS and Team optimize ignore them: they time each buff from your rotation, which is more accurate. Use Team optimize to gear the whole team.'
      )}
    </TeamOptimizeAdvice>
  )
}

function TeamDps({
  teamId,
  total,
  rotationTime,
  foundDps,
}: Omit<Parameters<typeof TeamNotice>[0], 'hasRotation'>) {
  const { t } = useTranslation('page_team')
  return (
    <Box sx={{ flexShrink: 0, ml: { xs: 6, sm: 1 }, minWidth: 96 }}>
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'baseline',
          columnGap: 1,
        }}
      >
        <Tooltip
          arrow
          title={t(
            'teamPage.dpsTip',
            'The rotation’s damage per second with the builds the team has now'
          )}
        >
          <Typography component="h2" sx={smallLabelSx}>
            {t('teamPage.dps', 'Team DPS')}
          </Typography>
        </Tooltip>
        {foundDps !== undefined && !!total && (
          <Tooltip
            arrow
            placement="top"
            title={t('teamPage.foundTip', {
              defaultValue:
                'Team optimize found gear for {{dps}} DPS ({{gain}}). The team isn’t wearing it yet: open the result to use it.',
              dps: formatRateFull(foundDps, undefined),
              gain: formatGain((foundDps * rotationTime) / total - 1),
            })}
          >
            <Link
              component={RouterLink}
              to={`/teams/${teamId}/optimize`}
              underline="hover"
              sx={{
                ...numSx,
                fontSize: 12,
                lineHeight: 1,
                fontWeight: 600,
                color: giTokens.signal,
              }}
            >
              {t('teamPage.found', {
                defaultValue: '{{dps}} found',
                dps: formatRateFull(foundDps, undefined),
              })}
            </Link>
          </Tooltip>
        )}
      </Box>
      <Typography sx={{ ...type.stat, fontSize: 20 }}>
        {total === undefined ? (
          <Skeleton width={90} />
        ) : (
          formatRateFull(total, rotationTime)
        )}
      </Typography>
    </Box>
  )
}
