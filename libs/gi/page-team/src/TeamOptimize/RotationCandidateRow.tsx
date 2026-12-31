import { Fold } from '@genshin-optimizer/common/ui'
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { FoundRotation } from '@genshin-optimizer/gi/rotation-search'
import { gainOver } from '@genshin-optimizer/gi/rotation-search'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import EditRoundedIcon from '@mui/icons-material/EditRounded'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  CircularProgress,
  Tooltip,
} from '@mui/material'
import { memo, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDamage } from './format'
import { MemberAvatar } from './MemberAvatar'
import { ChangeTags, useChangeSummary } from './RotationChangeTags'
import {
  ErLine,
  FirstRotation,
  firstTold,
  playedKey,
  RotationView,
} from './RotationSearchRows'
import { laneColor } from './RotationTimeline'
import { shownLength } from './rotationLength'
import { focusSx, numSx, tokens, type } from './ui'

/** What a rotation changes of yours is only told of up to this many things */
const FEW_CHANGES = 3

/** The rotations found: a line each, hairlines between them, the opened one a card */
export const candidateListSx = {
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
  '& > [data-open="false"] + [data-open="false"]': {
    borderTopColor: giTokens.hairline,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
  },
} as const

/** The width of "Use" and of "In use": the figures beside them line up */
const USE_WIDTH = 58

/** A rotation is being used: this row's, or another one's */
export type RowUse = 'this' | 'other'

/**
 * A row's "Use": the rotation made the tab's own, mid-search too (the search ends), filled on the
 * opened row; a spinner until the tab has it
 */
function UseButton({
  solid,
  label,
  tip,
  using,
  onClick,
}: {
  solid: boolean
  label: string
  tip: string
  using?: RowUse
  onClick: () => void
}) {
  const { t } = useTranslation('page_team')
  const isBusy = using === 'this'
  return (
    <Tooltip arrow describeChild title={tip} placement="top" enterDelay={400}>
      <Box
        component="span"
        sx={{ display: 'inline-flex', mr: { xs: 0.75, sm: 1.25 } }}
      >
        <Button
          size="small"
          variant={solid ? 'contained' : 'outlined'}
          color="inherit"
          aria-label={label}
          aria-busy={isBusy || undefined}
          disabled={using === 'other'}
          onClick={isBusy ? undefined : onClick}
          sx={[
            {
              ...focusSx,
              minWidth: USE_WIDTH,
              height: { xs: 34, sm: 29 },
              px: 1,
              fontSize: 12.5,
              fontWeight: 600,
              borderRadius: 1.5,
            },
            solid
              ? giCtaSx
              : {
                  borderColor: tokens.hairlineStrong,
                  bgcolor: alpha('#fff', 0.02),
                  '&:hover': {
                    borderColor: alpha('#fff', 0.33),
                    bgcolor: alpha('#fff', 0.06),
                  },
                },
            isBusy && { pointerEvents: 'none' },
          ]}
        >
          {isBusy ? (
            <CircularProgress
              aria-hidden
              size={15}
              thickness={5}
              color="inherit"
              sx={{
                '@media (prefers-reduced-motion: reduce)': {
                  '&, & *': { animation: 'none' },
                },
              }}
            />
          ) : (
            t('teamOpt.search.use', 'Use')
          )}
        </Button>
      </Box>
    </Tooltip>
  )
}

/**
 * A rotation found, with builds of its own: the rotation (of a search that only `tweaks` yours, the
 * member it changes first and what changes) and its first rotation under it, its length and DPS,
 * how that compares, and "Use". Yours with another first rotation is told as that. Opened: the
 * Energy Recharge it needs, its clear time, what it changes of yours, and the way to the writer.
 */
export const CandidateRow = memo(function CandidateRow({
  rotation,
  yours,
  tweaks,
  against,
  names,
  team,
  defaultOpen,
  running,
  inUse,
  withBuilds,
  using,
  onUse,
  onWrite,
}: {
  rotation: FoundRotation
  /** The rotation written: what this one changes of it */
  yours?: FoundRotation
  /** The search only changed yours: a row is what it changes, not the rotation again */
  tweaks: boolean
  /** What it is compared with: yours, else the best */
  against: Pick<FoundRotation, 'dps' | 'clear'>
  names: readonly RotationMember[]
  /** Team optimize's builds (from the inventory), not KQM's */
  team: boolean
  /** Opened until the player folds or opens it (the best, once the search ends) */
  defaultOpen: boolean
  /** The search still runs ("Use" ends it) */
  running: boolean
  /** The tab has it now: no "Use" */
  inUse: boolean
  /** "Use" brings its builds too: they are for the tab's settings as they are */
  withBuilds: boolean
  using?: RowUse
  onUse: (rotation: FoundRotation) => void
  onWrite: (rotation: FoundRotation) => void
}) {
  const { t } = useTranslation('page_team')
  const [toggled, setToggled] = useState<boolean>()
  const open = toggled ?? defaultOpen
  const { text, dps, time, play, clear } = rotation
  const opener = rotation.opener?.text
  const steps = useMemo(() => rotationWords(text, names), [text, names])
  const first = useMemo(
    () => firstTold(opener, steps, names),
    [opener, steps, names]
  )
  const yourText = yours?.text
  const yourOpener = yours?.opener?.text
  const yourSteps = useMemo(
    () => (yourText ? rotationWords(yourText, names) : undefined),
    [yourText, names]
  )
  const yourFirst = useMemo(
    () => yourSteps && firstTold(yourOpener, yourSteps, names),
    [yourOpener, yourSteps, names]
  )
  const changes = useChangeSummary(
    play,
    steps,
    yours?.play ?? play,
    yourSteps ?? steps,
    names
  )
  const isOtherFirst = !!yours && first?.key !== yourFirst?.key
  /** Your rotation, begun otherwise */
  const isOnlyFirst = text === yourText
  const few = !!yours && changes.tags.filter((c) => !c.er).length <= FEW_CHANGES
  const asChanges = tweaks && few && !isOnlyFirst
  const tags =
    isOtherFirst && !isOnlyFirst
      ? [
          ...changes.tags.filter((c) => !c.er),
          {
            text: first
              ? t('teamOpt.search.itemFirst', 'Another first rotation')
              : t('teamOpt.search.itemNoFirst', 'Without your opener'),
          },
          ...changes.tags.filter((c) => c.er),
        ]
      : changes.tags
  const who = asChanges
    ? (changes.characterKey ?? steps[0]?.characterKey)
    : steps[0]?.characterKey
  const whoName = names.find((n) => n.characterKey === who)?.name ?? who
  const gain = gainOver(rotation, against)
  /** Seconds the enemy falls sooner, where the search went by that */
  const sooner =
    clear !== undefined && against.clear !== undefined
      ? against.clear - clear
      : undefined
  const isGain = gain >= 0
  const isTie =
    sooner !== undefined ? Math.abs(sooner) < 0.05 : Math.abs(gain) < 5e-4
  const gainText = isTie
    ? sooner !== undefined
      ? '0.0 s'
      : '0.0%'
    : sooner !== undefined
      ? `${isGain ? '−' : '+'}${Math.abs(sooner).toFixed(1)} s`
      : Number.isFinite(gain) && gain > -1
        ? `${isGain ? '+' : '−'}${Math.abs(gain * 100).toFixed(1)}%`
        : ''
  const length = shownLength(time, play.pace)
  const shorter = yours ? shownLength(yours.time, yours.play.pace) - length : 0
  const seconds = `${length.toFixed(1)} s`
  const dpsText = formatDamage(dps, true)
  const firstChange = !first
    ? t('teamOpt.search.onlyNoFirst', 'without your opener')
    : isOtherFirst
      ? t('teamOpt.search.onlyFirst', 'with a better first rotation')
      : t(
          'teamOpt.search.onlyCounted',
          'with your opener counted as its first rotation'
        )
  const useTip = [
    withBuilds
      ? t(
          'teamOpt.search.useBuildsTip',
          'Use this rotation with its builds: the tab shows this DPS.'
        )
      : t(
          'teamOpt.search.useOnlyTip',
          'Its builds were found with other settings: only the rotation is used.'
        ),
    running && t('teamOpt.search.useEndsTip', 'The search ends.'),
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <Box
      data-key={playedKey(rotation)}
      data-open={open}
      sx={{
        borderRadius: tokens.radius.inset,
        border: '1px solid transparent',
        transition: `background-color 150ms ${tokens.ease}, border-color 150ms ${tokens.ease}`,
        ...(open
          ? {
              bgcolor: tokens.inset,
              borderColor: tokens.hairlineStrong,
              my: 0.375,
            }
          : { '&:hover': { bgcolor: alpha('#fff', 0.025) } }),
      }}
    >
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) auto',
          alignItems: 'center',
        }}
      >
        <ButtonBase
          aria-expanded={open}
          onClick={() => setToggled(!open)}
          sx={{
            ...focusSx,
            display: 'grid',
            gridTemplateColumns: {
              xs: asChanges
                ? 'minmax(0, 1fr) 90px 48px 14px'
                : 'auto auto minmax(0, 1fr)',
              sm: 'minmax(0, 1fr) 42px 104px 50px 16px',
            },
            columnGap: { xs: 0.75, sm: 1.25 },
            rowGap: 0.75,
            alignItems: 'center',
            justifyItems: 'end',
            minHeight: { xs: 56, sm: 46 },
            px: { xs: 0.75, sm: 1.25 },
            py: 0.875,
            textAlign: 'left',
            borderRadius: tokens.radius.inset,
          }}
        >
          <Box
            sx={{
              gridColumn: { xs: asChanges ? 'auto' : '1 / -1', sm: 'auto' },
              justifySelf: 'stretch',
              minWidth: 0,
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr)',
              rowGap: 0.625,
            }}
          >
            {isOnlyFirst ? (
              <Box sx={{ fontSize: 13, color: 'text.secondary' }}>
                <Box
                  component="span"
                  sx={{ color: 'text.primary', fontWeight: 600 }}
                >
                  {t('teamOpt.search.yourRotation', 'Your rotation')}
                </Box>{' '}
                {firstChange}
              </Box>
            ) : asChanges ? (
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: 'auto minmax(0, 1fr)',
                  columnGap: 1,
                  alignItems: 'center',
                }}
              >
                {who ? <MemberAvatar characterKey={who} size={23} /> : <span />}
                <Box
                  sx={{
                    minWidth: 0,
                    display: { xs: 'grid', sm: 'flex' },
                    alignItems: 'baseline',
                    columnGap: 0.875,
                    rowGap: 0.125,
                    lineHeight: 1.25,
                  }}
                >
                  <Box
                    component="span"
                    sx={(theme) => ({
                      color: who ? laneColor(theme, who) : undefined,
                      fontWeight: 600,
                      fontSize: { xs: 12.5, sm: 13 },
                      whiteSpace: 'nowrap',
                    })}
                  >
                    {whoName}
                  </Box>
                  <Box
                    component="span"
                    sx={{
                      minWidth: 0,
                      fontSize: { xs: 11.5, sm: 12.5 },
                      color: 'text.secondary',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: { xs: 'normal', sm: 'nowrap' },
                      display: { xs: '-webkit-box', sm: 'block' },
                      WebkitLineClamp: { xs: 2 },
                      WebkitBoxOrient: 'vertical',
                    }}
                  >
                    {changes.text}
                  </Box>
                </Box>
              </Box>
            ) : (
              <RotationView
                steps={steps}
                from={few ? yourSteps : undefined}
                compact
              />
            )}
            {first && (!asChanges || isOtherFirst) && (
              <FirstRotation
                first={first}
                changes={isOnlyFirst || (asChanges && isOtherFirst)}
              />
            )}
          </Box>
          <Box
            component="span"
            sx={{
              ...numSx,
              display: { xs: 'none', sm: 'block' },
              fontSize: 12,
              color: 'text.secondary',
              whiteSpace: 'nowrap',
            }}
          >
            {seconds}
          </Box>
          <Tooltip
            arrow
            title={
              team
                ? t(
                    'teamOpt.search.teamCheckedTip',
                    'With builds of its own from your inventory'
                  )
                : t('teamOpt.search.checkedTip', 'With KQM builds of its own')
            }
            placement="top"
            enterDelay={300}
          >
            <Box
              component="span"
              sx={{
                ...numSx,
                display: { xs: asChanges ? 'grid' : 'flex', sm: 'grid' },
                alignItems: 'baseline',
                columnGap: 1,
                justifyItems: 'end',
                whiteSpace: 'nowrap',
              }}
            >
              <Box
                component="span"
                sx={{
                  fontWeight: 600,
                  fontSize: { xs: 12, sm: 13.5 },
                }}
              >
                {dpsText}
                <Box
                  component="span"
                  sx={{
                    fontSize: { xs: 10, sm: 11 },
                    fontWeight: 400,
                    color: 'text.secondary',
                    ml: 0.5,
                  }}
                >
                  DPS
                </Box>
              </Box>
              <Box
                component="span"
                sx={{
                  display: { xs: 'block', sm: 'none' },
                  fontSize: 11,
                  color: 'text.secondary',
                  mt: asChanges ? 0.25 : 0,
                }}
              >
                {seconds}
              </Box>
            </Box>
          </Tooltip>
          <Box
            component="span"
            sx={{
              ...numSx,
              fontWeight: 650,
              fontSize: { xs: 12.5, sm: 13.5 },
              color:
                !yours || isTie
                  ? 'text.secondary'
                  : isGain
                    ? 'success.main'
                    : 'warning.main',
              whiteSpace: 'nowrap',
            }}
          >
            {(yours || gain < -5e-4) && gainText}
          </Box>
          <ExpandMoreRoundedIcon
            sx={{
              fontSize: { xs: 16, sm: 18 },
              color: 'text.secondary',
              transition: `transform 180ms ${tokens.ease}`,
              transform: open ? 'none' : 'rotate(-90deg)',
              '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
            }}
          />
        </ButtonBase>
        {inUse ? (
          <Box
            component="span"
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 0.375,
              minWidth: USE_WIDTH,
              height: { xs: 34, sm: 29 },
              mr: { xs: 0.75, sm: 1.25 },
              fontSize: 12.5,
              fontWeight: 600,
              color: 'success.main',
              whiteSpace: 'nowrap',
            }}
          >
            <CheckRoundedIcon sx={{ fontSize: 16 }} />
            {t('teamOpt.search.inUse', 'In use')}
          </Box>
        ) : (
          <UseButton
            solid={open}
            label={t('teamOpt.search.useRow', {
              defaultValue: 'Use {{name}} · {{change}}, {{dps}} DPS',
              name: isOnlyFirst
                ? t('teamOpt.search.yourRotation', 'Your rotation')
                : whoName,
              change: isOnlyFirst
                ? firstChange
                : asChanges
                  ? changes.text
                  : wordsRotationText(steps),
              dps: dpsText,
            })}
            tip={useTip}
            using={using}
            onClick={() => onUse(rotation)}
          />
        )}
      </Box>
      <Fold in={open} unmountOnExit>
        <Box
          sx={{
            px: { xs: 1, sm: 1.5 },
            pb: 1.25,
            pt: 0.25,
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr)',
            gap: 1,
          }}
        >
          {(asChanges || isOnlyFirst) && (
            <RotationView
              steps={steps}
              from={asChanges ? yourSteps : undefined}
              compact
            />
          )}
          {asChanges && first && !isOtherFirst && (
            <FirstRotation first={first} />
          )}
          <Box
            sx={{
              ...type.label,
              ...numSx,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              columnGap: 1.5,
              rowGap: 0.5,
            }}
          >
            {Math.abs(shorter) >= 0.05 && (
              <span>
                {shorter > 0
                  ? t('teamOpt.search.shorter', {
                      defaultValue: '{{seconds}} s shorter',
                      seconds: shorter.toFixed(1),
                    })
                  : t('teamOpt.search.longer', {
                      defaultValue: '{{seconds}} s longer',
                      seconds: (-shorter).toFixed(1),
                    })}
              </span>
            )}
            <ErLine er={play.er} names={names} />
            {clear !== undefined && (
              <span>
                {yours?.clear !== undefined
                  ? t('teamOpt.search.clearVs', {
                      defaultValue: '{{seconds}} s clear ({{change}} s)',
                      seconds: clear.toFixed(1),
                      change: `${clear <= yours.clear ? '−' : '+'}${Math.abs(clear - yours.clear).toFixed(1)}`,
                    })
                  : t('teamOpt.search.clear', {
                      defaultValue: '{{seconds}} s clear',
                      seconds: clear.toFixed(1),
                    })}
              </span>
            )}
            <Tooltip
              arrow
              describeChild
              title={t(
                'teamOpt.search.openWriterTip',
                'See how it plays, or change it, before you use it'
              )}
              placement="top"
              enterDelay={400}
            >
              <Box component="span" sx={{ ml: 'auto', mr: -0.625 }}>
                <Button
                  size="small"
                  color="inherit"
                  disabled={!!using}
                  onClick={() => onWrite(rotation)}
                  startIcon={
                    <EditRoundedIcon sx={{ fontSize: '15px !important' }} />
                  }
                  sx={{
                    ...focusSx,
                    fontSize: 12.5,
                    whiteSpace: 'nowrap',
                    color: 'text.secondary',
                    '&:hover': { color: 'text.primary' },
                  }}
                >
                  {t('teamOpt.search.openWriter', 'Open in the writer')}
                </Button>
              </Box>
            </Tooltip>
          </Box>
          {few && (changes.more || !asChanges || isOtherFirst) && (
            <ChangeTags tags={tags} />
          )}
        </Box>
      </Fold>
    </Box>
  )
})
