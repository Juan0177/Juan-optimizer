import { Fold } from '@genshin-optimizer/common/ui'
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  Tooltip,
  Typography,
} from '@mui/material'
import { memo, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDamage } from './format'
import { MemberAvatar } from './MemberAvatar'
import { ChangeTags, useChangeSummary } from './RotationChangeTags'
import { ErLine, type FightScoreOf, RotationView } from './RotationSearchRows'
import { laneColor } from './RotationTimeline'
import type { FoundOpener, FoundRotation } from './rotationSearchRun'
import { focusSx, hairline, numSx, tokens, type } from './ui'

/** What a rotation changes of yours is only told of up to this many things */
const FEW_CHANGES = 3

/** The better rotations' list: a line each, hairlines between them, the opened one a card */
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

/**
 * A row's "Use": the rotation (and the opener found for it) into the writer, mid-search too (the
 * search stops), filled on the opened row
 */
function UseButton({
  solid,
  label,
  tip,
  onClick,
}: {
  solid: boolean
  label: string
  tip: string
  onClick: () => void
}) {
  const { t } = useTranslation('page_team')
  return (
    <Tooltip arrow title={tip} placement="top" enterDelay={400}>
      <Button
        size="small"
        variant={solid ? 'contained' : 'outlined'}
        color="inherit"
        aria-label={label}
        onClick={onClick}
        sx={[
          {
            ...focusSx,
            minWidth: 48,
            height: { xs: 34, sm: 29 },
            px: 1.25,
            mr: { xs: 0.75, sm: 1.25 },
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
        ]}
      >
        {t('teamOpt.search.use', 'Use')}
      </Button>
    </Tooltip>
  )
}

/**
 * A rotation found: the rotation (of a search that only `tweaks` yours, the member it changes first
 * and what changes), its length and DPS, how that compares, and "Use". Opened: its Energy Recharge
 * needs, what it changes of yours, and the opener found for it.
 */
export const CandidateRow = memo(function CandidateRow({
  rotation,
  yours,
  tweaks,
  best,
  names,
  team,
  fightScore,
  opener,
  defaultOpen,
  running,
  inUse,
  onUse,
}: {
  rotation: FoundRotation
  /** The rotation written: what it changes of it, and by how much it is better */
  yours?: FoundRotation
  /** The search only changed yours: a row is what it changes, not the rotation again */
  tweaks: boolean
  /** The best one's DPS: without yours, how far this one is behind it */
  best: number
  names: RotationMember[]
  /** Team optimize's builds (from the inventory), not KQM's */
  team: boolean
  /** Its fight against the tab's enemy, when the search scored its clear time */
  fightScore?: FightScoreOf
  /** An opener found for it that beats the one written: "Use" takes both */
  opener?: FoundOpener
  /** Opened until the player folds or opens it (the best, once the search ends) */
  defaultOpen: boolean
  /** The search still runs ("Use" stops it) */
  running: boolean
  /** The rotation written now: no "Use" */
  inUse?: boolean
  onUse: (text: string, opener?: FoundOpener) => void
}) {
  const { t } = useTranslation('page_team')
  const [toggled, setToggled] = useState<boolean>()
  const open = toggled ?? defaultOpen
  const { text, dps, checked, play, funded } = rotation
  const clear = fightScore?.(play)?.seconds
  const yourClear = yours && fightScore?.(yours.play)?.seconds
  const openerSteps = useMemo(
    () => (opener ? rotationWords(opener.opener, names) : undefined),
    [opener, names]
  )
  const steps = useMemo(() => rotationWords(text, names), [text, names])
  const yourText = yours?.text
  const yourSteps = useMemo(
    () => (yourText ? rotationWords(yourText, names) : undefined),
    [yourText, names]
  )
  const changes = useChangeSummary(
    play,
    steps,
    yours?.play ?? play,
    yourSteps ?? steps,
    names
  )
  const few = !!yours && changes.tags.filter((c) => !c.er).length <= FEW_CHANGES
  const asChanges = tweaks && few
  const who = asChanges
    ? (changes.characterKey ?? steps[0]?.characterKey)
    : steps[0]?.characterKey
  const whoName = names.find((n) => n.characterKey === who)?.name ?? who
  const gain = dps / (yours?.dps ?? best) - 1
  const shorter = yours ? yours.play.time - play.time : 0
  const seconds = `${play.time.toFixed(1)} s`
  const dpsText = `${checked ? '' : '≈'}${formatDamage(dps, true)}`
  const tip = !checked
    ? t(
        'teamOpt.search.estimatedTip',
        'About what it would have with builds of its own, going by how it plays with the builds of another rotation of this search'
      )
    : team
      ? t(
          'teamOpt.search.teamCheckedTip',
          'With builds of its own from your inventory'
        )
      : t('teamOpt.search.checkedTip', 'With KQM builds of its own')
  const useTip = checked
    ? running
      ? t(
          'teamOpt.search.useStopTip',
          'Stop the search and open this rotation in the writer'
        )
      : t('teamOpt.search.useTip', 'Open this rotation in the writer')
    : running
      ? t(
          'teamOpt.search.useStopReplayTip',
          'Stop the search and open this rotation in the writer. Replay only: its builds aren’t checked yet.'
        )
      : t(
          'teamOpt.search.useReplayTip',
          'Open this rotation in the writer. Replay only: its builds aren’t checked.'
        )
  return (
    <Box
      data-key={text}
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
          {asChanges ? (
            <Box
              sx={{
                justifySelf: 'stretch',
                minWidth: 0,
                display: 'grid',
                gridTemplateColumns: 'auto minmax(0, 1fr)',
                columnGap: 1,
                alignItems: 'center',
              }}
            >
              <Box
                sx={{
                  gridRow: { xs: '1 / 3', sm: 'auto' },
                  display: 'flex',
                }}
              >
                {who && <MemberAvatar characterKey={who} size={23} />}
              </Box>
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
            <Box
              sx={{
                gridColumn: { xs: '1 / -1', sm: 'auto' },
                justifySelf: 'stretch',
                minWidth: 0,
              }}
            >
              <RotationView
                steps={steps}
                from={few ? yourSteps : undefined}
                compact
              />
            </Box>
          )}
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
          <Tooltip arrow title={tip} placement="top" enterDelay={300}>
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
              color: yours
                ? gain >= 0
                  ? 'success.main'
                  : 'warning.main'
                : 'text.secondary',
              whiteSpace: 'nowrap',
            }}
          >
            {(yours || gain < -5e-4) &&
              `${gain >= 0 ? '+' : '−'}${Math.abs(gain * 100).toFixed(1)}%`}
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
              gap: 0.5,
              minWidth: 48,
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
              name: whoName,
              change: asChanges ? changes.text : wordsRotationText(steps),
              dps: dpsText,
            })}
            tip={useTip}
            onClick={() => onUse(text, opener)}
          />
        )}
      </Box>
      <Fold in={open} unmountOnExit>
        <Box
          sx={{
            px: { xs: 1, sm: 1.5 },
            pb: 1.5,
            pt: 0.25,
            display: 'grid',
            gap: 1,
          }}
        >
          {asChanges && <RotationView steps={steps} from={yourSteps} compact />}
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
            <ErLine
              er={play.er}
              names={names}
              funded={funded}
              team={team}
              checked={checked}
              allowed={yours?.play.er}
            />
            {clear !== undefined && (
              <span>
                {yourClear !== undefined
                  ? t('teamOpt.search.clearVs', {
                      defaultValue: '{{seconds}} s clear ({{change}} s)',
                      seconds: clear.toFixed(1),
                      change: `${clear <= yourClear ? '−' : '+'}${Math.abs(clear - yourClear).toFixed(1)}`,
                    })
                  : t('teamOpt.search.clear', {
                      defaultValue: '{{seconds}} s clear',
                      seconds: clear.toFixed(1),
                    })}
              </span>
            )}
          </Box>
          {few && (changes.more || !asChanges) && (
            <ChangeTags tags={changes.tags} />
          )}
          {openerSteps && opener && (
            <Box
              sx={{ display: 'grid', gap: 0.75, pt: 1, borderTop: hairline }}
            >
              <Typography sx={{ ...type.label, ...numSx }}>
                {opener.turnsCounted
                  ? t('teamOpt.search.firstFoundTurns', {
                      defaultValue:
                        'A better first rotation for it (+{{gain}}%), counted as rotation 1 (Use turns on Opener counted):',
                      gain: (opener.gain * 100).toFixed(1),
                    })
                  : opener.counted
                    ? t('teamOpt.search.firstFound', {
                        defaultValue:
                          'A better first rotation for it (+{{gain}}%), used as your counted opener:',
                        gain: (opener.gain * 100).toFixed(1),
                      })
                    : t('teamOpt.search.openerFound', {
                        defaultValue:
                          'A better opener for it (+{{gain}}%), used with it:',
                        gain: (opener.gain * 100).toFixed(1),
                      })}
              </Typography>
              <RotationView steps={openerSteps} compact />
            </Box>
          )}
        </Box>
      </Fold>
    </Box>
  )
})
