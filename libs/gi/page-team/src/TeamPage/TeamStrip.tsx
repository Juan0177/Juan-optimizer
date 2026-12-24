import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { firstRotations, openerCounted } from '@genshin-optimizer/engine/sim'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import { hasTeamAttacks } from '@genshin-optimizer/engine/team'
import { useDatabase, useTeam } from '@genshin-optimizer/gi/db-ui'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import { showUndoToast, TeamOptimizeIcon } from '@genshin-optimizer/gi/ui'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import {
  Box,
  Button,
  IconButton,
  Link,
  Skeleton,
  Tooltip,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'
import { kqmTheorycraftingEnabled } from '../featureFlags'
import { formatGain, formatRateFull } from '../TeamOptimize/format'
import { RotationReadout } from '../TeamOptimize/RotationInline'
import { useMemberNames } from '../TeamOptimize/rotationReplay'
import {
  copyRotationFromKqm,
  keepRotations,
  rotationIdOf,
  useAppliedRotation,
  useRotationSettings,
} from '../TeamOptimize/rotationStore'
import { fitsTeam } from '../TeamOptimize/rotationText'
import { hairline, numSx, Panel, smallLabelSx, type } from '../TeamOptimize/ui'

/**
 * The team at a glance: its DPS, the rotation it is from, and the way to Team optimize. A team with
 * a rotation on the KQM tab only can use that one from here
 */
export function TeamStrip({
  teamId,
  members,
  hasRotation,
  total,
  rotationTime,
  foundDps,
}: {
  teamId: string
  members: TeamOptMember[]
  hasRotation: boolean
  /** The rotation's damage with the builds now (undefined: being worked out) */
  total: number | undefined
  rotationTime: number
  /** What Team optimize found for it, better and not in use */
  foundDps: number | undefined
}) {
  const { t } = useTranslation('page_team')
  const names = useMemberNames(members)
  const written = useAppliedRotation(rotationIdOf(teamId))
  const kqm = useKqmRotation(teamId, names)
  const offered = !hasRotation && !written.trim() && !!kqm
  const text = offered ? kqm.text : written
  const { opener, timing } = useRotationSettings(rotationIdOf(teamId, offered))
  return (
    <Panel
      component="section"
      sx={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: { xs: 'wrap', [hasRotation ? 'md' : 'sm']: 'nowrap' },
        columnGap: 3,
        rowGap: 1.5,
        minHeight: 84,
      }}
    >
      {hasRotation && (
        <Box
          sx={{
            flex: { xs: '1 1 0', md: 'none' },
            minWidth: { xs: 128, md: 172 },
          }}
        >
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'baseline',
              columnGap: 1.25,
              rowGap: 0.5,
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
          <Typography sx={{ ...type.figure, ...numSx, fontSize: 28, mt: 0.5 }}>
            {total === undefined ? (
              <Skeleton width={110} />
            ) : (
              formatRateFull(total, rotationTime)
            )}
          </Typography>
        </Box>
      )}
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          flexBasis: { xs: '100%', sm: 0 },
          ...(hasRotation && {
            order: { xs: 2, md: 0 },
            flexBasis: { xs: '100%', md: 0 },
            pl: { md: 3 },
            borderLeft: { md: hairline },
          }),
        }}
      >
        {text.trim() ? (
          <>
            {offered && (
              <Typography component="h2" sx={{ ...smallLabelSx, mb: 0.5 }}>
                {t('teamPage.kqmRotation', 'KQM rotation')}
              </Typography>
            )}
            <TwoLines key={text}>
              <RotationReadout
                text={text}
                opener={opener}
                first={firstRotations(timing)}
                counted={openerCounted(timing)}
                names={names}
              />
            </TwoLines>
            {offered && (
              <Typography sx={{ ...type.label, mt: 0.75 }}>
                {t(
                  'teamPage.useKqmHint',
                  'Use it to see the team’s DPS with the builds it has now.'
                )}
              </Typography>
            )}
          </>
        ) : hasRotation ? (
          <Typography sx={type.label}>
            {t('teamPage.byHand', 'Attacks entered by hand on Team optimize')}
          </Typography>
        ) : (
          <>
            <Typography component="h2" sx={type.title}>
              {t('teamPage.noRotation', 'No rotation yet')}
            </Typography>
            <Typography sx={{ ...type.label, mt: 0.25 }}>
              {t(
                'teamPage.noRotationHint',
                'Write the team’s rotation on Team optimize: its DPS, and when each buff is up, follow from it.'
              )}
            </Typography>
          </>
        )}
      </Box>
      {offered ? (
        <Box
          sx={{
            display: 'flex',
            flexDirection: { xs: 'row-reverse', sm: 'column' },
            flexGrow: { xs: 1, sm: 0 },
            flexShrink: 0,
            gap: 0.75,
          }}
        >
          <Button
            variant="contained"
            startIcon={<TeamOptimizeIcon />}
            onClick={kqm.use}
            sx={[giCtaSx, { flexGrow: { xs: 1, sm: 0 } }]}
          >
            {t('teamPage.useKqm', 'Use this rotation')}
          </Button>
          <Button
            component={RouterLink}
            to={`/teams/${teamId}/optimize`}
            size="small"
            color="inherit"
          >
            {t('teamPage.writeAnother', 'Write another')}
          </Button>
        </Box>
      ) : (
        <Button
          component={RouterLink}
          to={`/teams/${teamId}/optimize`}
          variant="contained"
          startIcon={<TeamOptimizeIcon />}
          sx={[
            giCtaSx,
            hasRotation
              ? { flexShrink: 0, ml: { xs: 'auto', md: 0 } }
              : { flexShrink: 0, flexGrow: { xs: 1, sm: 0 } },
          ]}
        >
          {hasRotation
            ? t('teamOpt.tab')
            : t('teamPage.writeRotation', 'Write a rotation')}
        </Button>
      )}
    </Panel>
  )
}

/** The team's KQM rotation, where all of it is these members', and taking it for Team optimize */
function useKqmRotation(teamId: string, names: RotationMember[]) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const text = useAppliedRotation(rotationIdOf(teamId, true))
  const attacks = useTeam(teamId)?.teamOpt?.kqm?.attacks
  return useMemo(
    () =>
      kqmTheorycraftingEnabled &&
      text.trim() &&
      hasTeamAttacks(attacks && { attacks }) &&
      fitsTeam(text, names)
        ? {
            text,
            use: () => {
              const undo = keepRotations(database, teamId)
              copyRotationFromKqm(database, teamId)
              showUndoToast({
                message: t(
                  'teamPage.usesKqm',
                  'The team now plays its KQM rotation'
                ),
                undo,
              })
            },
          }
        : undefined,
    [database, teamId, text, attacks, names, t]
  )
}

/** The first two lines of a rotation, fading out when there are more; then all of it on a click */
function TwoLines({ children }: { children: ReactNode }) {
  const { t } = useTranslation('page_team')
  const box = useRef<HTMLDivElement>(null)
  const [cut, setCut] = useState(false)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const el = box.current
    if (!el || open || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(() =>
      setCut(el.scrollHeight > el.clientHeight + 2)
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [open])
  return (
    <Box sx={{ position: 'relative', pr: cut ? 4.5 : 0 }}>
      <Box
        ref={box}
        sx={{
          maxHeight: open ? undefined : 58,
          overflow: 'hidden',
          ...(cut &&
            !open && {
              maskImage: 'linear-gradient(180deg, #000 74%, transparent)',
            }),
        }}
      >
        {children}
      </Box>
      {cut && (
        <IconButton
          size="small"
          aria-expanded={open}
          aria-label={
            open
              ? t('teamPage.lessRotation', 'Show less of the rotation')
              : t('teamPage.allRotation', 'Show the whole rotation')
          }
          onClick={() => setOpen((o) => !o)}
          sx={{ position: 'absolute', right: -6, bottom: -4, p: 0.75 }}
        >
          <ExpandMoreRoundedIcon
            sx={{ transform: open ? 'rotate(180deg)' : undefined }}
          />
        </IconButton>
      )}
    </Box>
  )
}
