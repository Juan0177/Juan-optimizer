import { Fold } from '@genshin-optimizer/common/ui'
import type { RotationCandidate } from '@genshin-optimizer/engine/optimizers/rotation'
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { rotationWords } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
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
import type { FoundOpener } from './rotationSearchFull'
import { focusSx, hairline, numSx, tokens, type } from './ui'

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
 * A better rotation, as one line: the member it changes first and what changes, its length, DPS
 * and gain, and "Use". Opened: the rotation with its changes marked, how its length and Energy
 * Recharge needs move, and the opener found for it.
 */
export const CandidateRow = memo(function CandidateRow({
  candidate,
  seed,
  names,
  funded,
  own,
  runDps,
  team,
  fightScore,
  opener,
  defaultOpen,
  running,
  inUse,
  onUse,
}: {
  candidate: RotationCandidate
  seed: RotationCandidate
  names: RotationMember[]
  funded: Partial<Record<CharacterKey, number>>
  /** Its DPS with builds of its own (null: none found; absent: not run) */
  own?: number | null
  /** The run's DPS with its builds, for the rotation searched from */
  runDps: number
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
  const clear = fightScore?.(candidate)?.seconds
  const seedClear = fightScore?.(seed)?.seconds
  const openerSteps = useMemo(
    () => (opener ? rotationWords(opener.opener, names) : undefined),
    [opener, names]
  )
  const steps = useMemo(
    () => rotationWords(candidate.text, names),
    [candidate.text, names]
  )
  const seedSteps = useMemo(
    () => rotationWords(seed.text, names),
    [seed.text, names]
  )
  const summary = useChangeSummary(candidate, steps, seed, seedSteps, names)
  const who = summary.characterKey ?? steps[0]?.characterKey
  const whoName = names.find((n) => n.characterKey === who)?.name ?? who
  const checked = typeof own === 'number' && runDps > 0
  // (past what the run's builds have, and past what your rotation already needs)
  const erOver =
    !checked &&
    team &&
    Object.entries(candidate.er).some(
      ([k, need]) =>
        need !== undefined &&
        need >
          Math.max(
            funded[k as CharacterKey] ?? 0,
            seed.er[k as CharacterKey] ?? 0
          )
    )
  const gain = checked
    ? own / runDps - 1
    : candidate.estimate / seed.estimate - 1
  const estimated = Math.abs(candidate.estimate - candidate.dps) > 0.5
  const shownDps = checked
    ? own
    : estimated
      ? candidate.estimate
      : candidate.dps
  const shorter = seed.time - candidate.time
  const seconds = `${candidate.time.toFixed(1)} s`
  const dpsText = `${!checked && estimated ? '≈' : ''}${formatDamage(shownDps, true)}`
  const tip = checked
    ? team
      ? t('teamOpt.search.teamOwnTip', {
          defaultValue:
            'With builds of its own from your inventory: {{own}} DPS, against {{run}} for your rotation’s. With your run’s builds it plays {{dps}} DPS.',
          own: formatDamage(own, true),
          run: formatDamage(runDps, true),
          dps: formatDamage(candidate.dps, true),
        })
      : t('teamOpt.search.ownTip', {
          defaultValue:
            'With its own KQM builds: {{own}} DPS, against {{run}} for your rotation’s. With your run’s builds it plays {{dps}} DPS.',
          own: formatDamage(own, true),
          run: formatDamage(runDps, true),
          dps: formatDamage(candidate.dps, true),
        })
    : estimated
      ? team
        ? t('teamOpt.search.teamEstimateTip', {
            defaultValue:
              'With your run’s builds it plays {{dps}} DPS; builds adjusted for its Energy Recharge needs would have about {{estimate}}.',
            dps: formatDamage(candidate.dps, true),
            estimate: formatDamage(candidate.estimate, true),
          })
        : t('teamOpt.search.estimateTip', {
            defaultValue:
              'With your KQM run’s builds it plays {{dps}} DPS; builds made for its Energy Recharge needs would have about {{estimate}}.',
            dps: formatDamage(candidate.dps, true),
            estimate: formatDamage(candidate.estimate, true),
          })
      : erOver
        ? t(
            'teamOpt.search.teamNeedsErTip',
            'Played with your run’s builds, which do not meet this rotation’s ER: optimizing builds for it may give lower DPS.'
          )
        : team
          ? t('teamOpt.search.teamPlayedTip', 'Played with your run’s builds.')
          : t('teamOpt.search.playedTip', 'Played with your KQM run’s builds.')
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
      data-key={candidate.text}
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
              xs: 'minmax(0, 1fr) 72px 48px 14px',
              sm: 'minmax(0, 1fr) 46px 92px 58px 16px',
            },
            columnGap: { xs: 0.75, sm: 1.25 },
            alignItems: 'center',
            justifyItems: 'end',
            minHeight: { xs: 56, sm: 46 },
            px: { xs: 0.75, sm: 1.25 },
            textAlign: 'left',
            borderRadius: tokens.radius.inset,
          }}
        >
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
                {summary.text}
              </Box>
            </Box>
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
          <Tooltip arrow title={tip} placement="top" enterDelay={300}>
            <Box
              component="span"
              sx={{
                ...numSx,
                display: 'grid',
                justifyItems: 'end',
                whiteSpace: 'nowrap',
              }}
            >
              <Box
                component="span"
                sx={{
                  fontWeight: 600,
                  fontSize: { xs: 12, sm: 13.5 },
                  color: erOver ? 'warning.main' : 'text.primary',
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
                  mt: 0.25,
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
              color: gain >= 0 ? 'success.main' : 'warning.main',
              whiteSpace: 'nowrap',
            }}
          >
            {gain >= 0 ? '+' : '−'}
            {Math.abs(gain * 100).toFixed(1)}%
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
              change: summary.text,
              dps: dpsText,
            })}
            tip={useTip}
            onClick={() => onUse(candidate.text, opener)}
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
          <RotationView steps={steps} from={seedSteps} compact />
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
              er={candidate.er}
              names={names}
              funded={funded}
              team={team}
              checked={checked}
              allowed={seed.er}
            />
            {clear !== undefined && (
              <span>
                {seedClear !== undefined
                  ? t('teamOpt.search.clearVs', {
                      defaultValue: '{{seconds}} s clear ({{change}} s)',
                      seconds: clear.toFixed(1),
                      change: `${clear <= seedClear ? '−' : '+'}${Math.abs(clear - seedClear).toFixed(1)}`,
                    })
                  : t('teamOpt.search.clear', {
                      defaultValue: '{{seconds}} s clear',
                      seconds: clear.toFixed(1),
                    })}
              </span>
            )}
          </Box>
          {summary.more && <ChangeTags tags={summary.tags} />}
          {erOver && !running && (
            <Typography sx={{ ...type.label, color: 'warning.main' }}>
              {t(
                'teamOpt.search.erShort',
                'Your run’s builds fall short of its Energy Recharge.'
              )}
            </Typography>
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
