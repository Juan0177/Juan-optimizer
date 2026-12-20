import type {
  FightScore,
  RotationCandidate,
  RotationScore,
  TriedRotation,
} from '@genshin-optimizer/engine/optimizers/rotation'
import type {
  RotationMember,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import { rotationWords } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { alpha, Box, Button, Tooltip, Typography } from '@mui/material'
import {
  Fragment,
  memo,
  type RefObject,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react'
import { useTranslation } from 'react-i18next'
import { formatDamage } from './format'
import { MemberAvatar } from './MemberAvatar'
import { RotationChangeTags } from './RotationChangeTags'
import { Arrow, mono } from './RotationInline'
import { laneColor } from './RotationTimeline'
import type { FoundOpener } from './rotationSearchFull'
import { focusSx, insetSx, numSx, quickSx, tokens, type } from './ui'

/** A rotation's fight against the tab's enemy (`fightObjective`) */
export type FightScoreOf = (score: RotationScore) => FightScore | undefined

export const reducedMotion = () =>
  typeof window !== 'undefined' &&
  !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Rows that move slide to their new place, new ones fade in (none with reduced motion) */
export function useListMotion(ref: RefObject<HTMLElement>, order: string) {
  const tops = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) {
      tops.current = new Map()
      return
    }
    const still = reducedMotion()
    const next = new Map<string, number>()
    for (const row of Array.from(el.children) as HTMLElement[]) {
      const key = row.dataset['key']
      if (!key) continue
      next.set(key, row.offsetTop)
      if (still || typeof row.animate !== 'function') continue
      const before = tops.current.get(key)
      if (before === undefined)
        row.animate(
          [
            { opacity: 0, transform: 'translateY(6px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 220, easing: tokens.ease }
        )
      else if (Math.abs(before - row.offsetTop) > 1)
        row.animate(
          [
            { transform: `translateY(${before - row.offsetTop}px)` },
            { transform: 'none' },
          ],
          { duration: 260, easing: tokens.ease }
        )
    }
    tops.current = next
  }, [ref, order])
}

/**
 * Per step, which of its words `from` doesn't have at the same member's same turn on the field
 * (those its words' longest common run leaves out): every word of a turn it doesn't have
 */
function changedWords(
  steps: readonly RotationWordStep[],
  from: readonly RotationWordStep[]
): boolean[][] {
  const seen = new Map<string, number>()
  return steps.map(({ characterKey, words }) => {
    const turn = seen.get(characterKey) ?? 0
    seen.set(characterKey, turn + 1)
    const before = from.filter((s) => s.characterKey === characterKey)[turn]
      ?.words
    if (!before) return words.map(() => true)
    // (the longest common run of the two, by dynamic programming, then walked back)
    const n = words.length
    const m = before.length
    const run = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0))
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--)
        run[i][j] =
          words[i] === before[j]
            ? run[i + 1][j + 1] + 1
            : Math.max(run[i + 1][j], run[i][j + 1])
    const changed = words.map(() => true)
    for (let i = 0, j = 0; i < n && j < m; )
      if (words[i] === before[j]) {
        changed[i] = false
        i++
        j++
      } else if (run[i + 1][j] >= run[i][j + 1]) i++
      else j++
    return changed
  })
}

/** A better opener found for your own rotation, kept as the best: shown with its own "Use" */
export function YourOpenerFound({
  opener,
  names,
  onUse,
}: {
  opener: FoundOpener
  names: RotationMember[]
  onUse: (text: string, opener?: FoundOpener) => void
}) {
  const { t } = useTranslation('page_team')
  const steps = useMemo(
    () => rotationWords(opener.opener, names),
    [opener.opener, names]
  )
  return (
    <Box
      sx={{
        ...insetSx,
        p: 1.5,
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        flexWrap: 'wrap',
      }}
    >
      <Box sx={{ display: 'grid', gap: 0.5, flex: '1 1 320px', minWidth: 0 }}>
        <Typography sx={{ ...type.label, ...numSx }}>
          {opener.turnsCounted
            ? t('teamOpt.search.firstFoundYoursTurns', {
                defaultValue:
                  'A better first rotation for your rotation (+{{gain}}%), counted as rotation 1 (Use turns on Opener counted):',
                gain: (opener.gain * 100).toFixed(1),
              })
            : opener.counted
              ? t('teamOpt.search.firstFoundYours', {
                  defaultValue:
                    'A better first rotation for your rotation (+{{gain}}%), used as your counted opener:',
                  gain: (opener.gain * 100).toFixed(1),
                })
              : t('teamOpt.search.openerFoundYours', {
                  defaultValue:
                    'A better opener for your rotation (+{{gain}}%), used with it:',
                  gain: (opener.gain * 100).toFixed(1),
                })}
        </Typography>
        <RotationView steps={steps} />
      </Box>
      <Button
        size="small"
        onClick={() => onUse(opener.text, opener)}
        sx={{
          ...focusSx,
          ml: 'auto',
          minWidth: 64,
          color: tokens.gold,
          bgcolor: alpha(giTokens.gold, 0.1),
          border: `1px solid ${alpha(giTokens.gold, 0.3)}`,
          '&:hover': {
            bgcolor: alpha(giTokens.gold, 0.18),
            borderColor: alpha(giTokens.gold, 0.55),
          },
        }}
      >
        {t('teamOpt.search.use', 'Use')}
      </Button>
    </Box>
  )
}

/** A rotation (or first rotation) a search just played: its estimate's gain over yours */
export type RecentTry = TriedRotation & { first: boolean }

/** How often a running search's lists refresh at most (ms) */
export const RECENT_MS = 100

/** The rotations a search just played, newest first: their changes from yours and their gains */
export function RecentTried({
  recent,
  names,
  yours,
}: {
  recent: readonly RecentTry[]
  names: RotationMember[]
  yours: readonly RotationWordStep[]
}) {
  const { t } = useTranslation('page_team')
  return (
    <Box sx={{ display: 'grid', gap: 0.5, mt: 1 }}>
      <Typography sx={type.label}>
        {recent[0]?.first
          ? t('teamOpt.search.lastTriedFirst', 'Last first rotations tried')
          : t('teamOpt.search.lastTried', 'Last tried')}
      </Typography>
      {recent.map((r, i) => (
        <RecentRow
          key={`${i}:${r.text}`}
          tried={r}
          names={names}
          yours={yours}
        />
      ))}
    </Box>
  )
}

function RecentRow({
  tried,
  names,
  yours,
}: {
  tried: RecentTry
  names: RotationMember[]
  yours: readonly RotationWordStep[]
}) {
  const { t } = useTranslation('page_team')
  const steps = useMemo(
    () => rotationWords(tried.text, names),
    [tried.text, names]
  )
  const { gain, kept } = tried
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
      <Box sx={{ flex: 1, minWidth: 0, opacity: kept ? 0.9 : 0.5 }}>
        <RotationView
          steps={steps}
          from={tried.first ? undefined : yours}
          oneLine
        />
      </Box>
      <Typography
        sx={{
          ...type.label,
          ...numSx,
          whiteSpace: 'nowrap',
          color:
            gain === undefined || !kept
              ? 'text.disabled'
              : gain > 1e-4
                ? 'success.main'
                : 'text.secondary',
        }}
      >
        {gain === undefined
          ? t('teamOpt.search.triedNotPlayed', "didn't play")
          : !kept
            ? t('teamOpt.search.triedNotKept', "doesn't fit")
            : `${gain > 0 ? '+' : ''}${(gain * 100).toFixed(1)}%`}
      </Typography>
    </Box>
  )
}

export function RotationView({
  steps,
  from,
  oneLine,
}: {
  steps: readonly RotationWordStep[]
  /** The rotation it is compared with: its words that differ, marked */
  from?: readonly RotationWordStep[]
  /** On one line, cut at the end (a list that updates as it searches) */
  oneLine?: boolean
}) {
  const changed = useMemo(
    () => from && changedWords(steps, from),
    [steps, from]
  )
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: oneLine ? 'nowrap' : 'wrap',
        overflow: oneLine ? 'hidden' : undefined,
        alignItems: 'center',
        columnGap: 0.75,
        rowGap: 0.5,
        minWidth: 0,
      }}
    >
      {steps.map((step, i) => (
        <Fragment key={i}>
          {i > 0 && <Arrow />}
          <Box
            component="span"
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.625,
              minWidth: 0,
            }}
          >
            <MemberAvatar characterKey={step.characterKey} size={20} />
            <Box
              component="span"
              sx={{
                display: 'inline-flex',
                alignItems: 'baseline',
                flexWrap: 'wrap',
                columnGap: 0.625,
                rowGap: 0.25,
                minWidth: 0,
              }}
            >
              <Box
                component="span"
                sx={(theme) => ({
                  color: laneColor(theme, step.characterKey),
                  fontWeight: 650,
                  fontSize: 13.5,
                  whiteSpace: 'nowrap',
                })}
              >
                {step.name}
              </Box>
              {step.words.map((word, k) => (
                <Box
                  key={k}
                  component="span"
                  sx={{
                    fontFamily: mono,
                    fontSize: 13.5,
                    letterSpacing: '0.01em',
                    color: 'text.primary',
                    // (a word your rotation doesn't have here: what this one changes)
                    ...(changed?.[i]?.[k] && {
                      color: tokens.gold,
                      fontWeight: 650,
                      px: 0.375,
                      mx: -0.375,
                      borderRadius: 0.75,
                      bgcolor: alpha(giTokens.gold, 0.14),
                    }),
                  }}
                >
                  {word}
                </Box>
              ))}
            </Box>
          </Box>
        </Fragment>
      ))}
    </Box>
  )
}

/** Each member's Energy Recharge need for the rotation, above its build's in amber */
export function ErLine({
  er,
  names,
  funded,
  team,
}: {
  er: RotationCandidate['er']
  names: RotationMember[]
  funded: Partial<Record<CharacterKey, number>>
  /** Team optimize's builds (from the inventory), not KQM's */
  team: boolean
}) {
  const { t } = useTranslation('page_team')
  return (
    <Box
      sx={{
        ...type.label,
        ...numSx,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 1.25,
        rowGap: 0.5,
      }}
    >
      <span>{t('teamOpt.search.erNeeded', 'ER needed')}</span>
      {names.map(({ characterKey, name }) => {
        const need = er[characterKey]
        if (need === undefined) return null
        const has = funded[characterKey] ?? 0
        const over = need > has
        const item = (
          <Box
            key={characterKey}
            component="span"
            aria-label={name}
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.5,
              whiteSpace: 'nowrap',
              color: over ? 'warning.main' : undefined,
              fontWeight: over ? 600 : undefined,
            }}
          >
            <MemberAvatar characterKey={characterKey} size={16} />
            {need}%
          </Box>
        )
        return over ? (
          <Tooltip
            key={characterKey}
            title={
              team
                ? t('teamOpt.search.teamErOver', {
                    defaultValue:
                      'More than the {{has}}% its build has: the builds found for it from your inventory need more',
                    has,
                  })
                : t('teamOpt.search.erOver', {
                    defaultValue:
                      'More than the {{has}}% its KQM build has: run KQM again to build for it',
                    has,
                  })
            }
          >
            {item}
          </Tooltip>
        ) : (
          <Fragment key={characterKey}>{item}</Fragment>
        )
      })}
    </Box>
  )
}

export const CandidateRow = memo(function CandidateRow({
  rank,
  candidate,
  seed,
  names,
  funded,
  own,
  runDps,
  team,
  fightScore,
  opener,
  onUse,
}: {
  rank: number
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
  onUse: (text: string, opener?: FoundOpener) => void
}) {
  const { t } = useTranslation('page_team')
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
  const checked = typeof own === 'number' && runDps > 0
  const erOver =
    !checked &&
    team &&
    Object.entries(candidate.er).some(
      ([k, need]) =>
        need !== undefined && need > (funded[k as CharacterKey] ?? 0)
    )
  const gain = checked
    ? own / runDps - 1
    : candidate.estimate / seed.estimate - 1
  const estimated = Math.abs(candidate.estimate - candidate.dps) > 0.5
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
  return (
    <Box
      data-key={candidate.text}
      sx={{
        ...quickSx,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 1.5,
        rowGap: 1,
        p: 1.25,
        pl: { xs: 1.25, sm: 1 },
        borderRadius: tokens.radius.inset,
        bgcolor: tokens.inset,
        border: `1px solid ${
          rank === 1 ? alpha(giTokens.gold, 0.35) : giTokens.hairline
        }`,
        '&:hover': {
          bgcolor: tokens.hover,
          borderColor:
            rank === 1 ? alpha(giTokens.gold, 0.55) : tokens.hairlineStrong,
        },
      }}
    >
      <Box
        sx={{
          ...numSx,
          display: { xs: 'none', sm: 'block' },
          width: 18,
          alignSelf: 'flex-start',
          pt: 0.25,
          textAlign: 'center',
          fontSize: 12.5,
          fontWeight: 600,
          color: rank === 1 ? tokens.gold : 'text.secondary',
        }}
      >
        {rank}
      </Box>
      <Box sx={{ flex: '1 1 340px', minWidth: 0, display: 'grid', gap: 0.75 }}>
        <RotationView steps={steps} from={seedSteps} />
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            columnGap: 1.5,
            rowGap: 0.5,
          }}
        >
          <Typography sx={{ ...type.label, ...numSx }}>
            {t('teamOpt.search.length', {
              defaultValue: '{{seconds}} s rotation',
              seconds: candidate.time.toFixed(1),
            })}
          </Typography>
          <ErLine er={candidate.er} names={names} funded={funded} team={team} />
          {clear !== undefined && (
            <Typography sx={{ ...type.label, ...numSx }}>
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
            </Typography>
          )}
        </Box>
        <RotationChangeTags
          candidate={candidate}
          steps={steps}
          yours={seed}
          yourSteps={seedSteps}
          names={names}
        />
        {openerSteps && opener && (
          <Box sx={{ display: 'grid', gap: 0.5 }}>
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
            <RotationView steps={openerSteps} />
          </Box>
        )}
      </Box>
      <Box sx={{ ml: 'auto', display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <Tooltip arrow title={tip} placement="top">
          <Box sx={{ textAlign: 'right' }}>
            <Typography
              sx={{
                ...type.stat,
                color: gain >= 0 ? 'success.main' : 'warning.main',
              }}
            >
              {!checked && estimated ? '≈' : ''}
              {gain >= 0 ? '+' : ''}
              {(gain * 100).toFixed(1)}%
            </Typography>
            <Typography
              sx={{
                ...type.label,
                ...numSx,
                whiteSpace: 'nowrap',
                color: erOver ? 'warning.main' : undefined,
              }}
            >
              {checked
                ? t('teamOpt.search.ownDps', {
                    defaultValue: '{{dps}} DPS · own builds',
                    dps: formatDamage(own, true),
                  })
                : estimated
                  ? t('teamOpt.search.estimateDps', {
                      defaultValue: '≈{{dps}} DPS',
                      dps: formatDamage(candidate.estimate, true),
                    })
                  : erOver
                    ? t('teamOpt.search.teamNeedsErDps', {
                        defaultValue: '{{dps}} DPS · needs more ER',
                        dps: formatDamage(candidate.dps, true),
                      })
                    : `${formatDamage(candidate.dps, true)} DPS`}
            </Typography>
            <Typography sx={{ ...type.label, ...numSx }}>
              {checked
                ? t(
                    'teamOpt.search.vsBuildRun',
                    'vs {{dps}} DPS · prior build run',
                    { dps: formatDamage(runDps, true) }
                  )
                : t('teamOpt.search.vsReplay', 'vs {{dps}} DPS · {{method}}', {
                    dps: formatDamage(seed.estimate, true),
                    method: estimated
                      ? t('teamOpt.search.estimate', 'estimate')
                      : t('teamOpt.search.replay', 'same builds'),
                  })}
            </Typography>
          </Box>
        </Tooltip>
        <Button
          size="small"
          onClick={() => onUse(candidate.text, opener)}
          sx={{
            ...focusSx,
            minWidth: 64,
            color: tokens.gold,
            bgcolor: alpha(giTokens.gold, 0.1),
            border: `1px solid ${alpha(giTokens.gold, 0.3)}`,
            '&:hover': {
              bgcolor: alpha(giTokens.gold, 0.18),
              borderColor: alpha(giTokens.gold, 0.55),
            },
          }}
        >
          {t('teamOpt.search.use', 'Use')}
        </Button>
      </Box>
    </Box>
  )
})
