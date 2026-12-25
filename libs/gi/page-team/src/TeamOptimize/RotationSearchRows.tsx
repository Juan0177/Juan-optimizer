import type {
  FightScore,
  RotationCandidate,
  RotationScore,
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
  type RefObject,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react'
import { useTranslation } from 'react-i18next'
import { formatDamage } from './format'
import { MemberAvatar } from './MemberAvatar'
import { Arrow, mono } from './RotationInline'
import { laneColor } from './RotationTimeline'
import type { FoundOpener } from './rotationSearchRun'
import { focusSx, insetSx, numSx, tokens, type } from './ui'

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

/** A rotation (or opener: `first`) a search just played */
export interface RecentTry {
  text: string
  /** Its DPS, as the rotations found count it; undefined: it can't be kept */
  dps?: number
  /** …or its play ended early, too far behind the best */
  low?: true
  first?: boolean
}

/** The tries a phone shows (the rest on a wider screen) */
const RECENT_PHONE = 3
/** How often a running search's lists refresh at most (ms) */
export const RECENT_MS = 100

/** The rotations a search just played, newest first: with one of yours, their gains over it */
export function RecentTried({
  recent,
  names,
  from,
  yours,
}: {
  recent: readonly RecentTry[]
  names: RotationMember[]
  /** The rotation they change: what they change is marked */
  from?: readonly RotationWordStep[]
  /** Your rotation's DPS; undefined: there is none to compare with */
  yours?: number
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
          from={from}
          yours={yours}
          wide={i >= RECENT_PHONE}
        />
      ))}
    </Box>
  )
}

function RecentRow({
  tried,
  names,
  from,
  yours,
  wide,
}: {
  tried: RecentTry
  names: RotationMember[]
  from?: readonly RotationWordStep[]
  yours?: number
  /** Shown only on a wider screen */
  wide: boolean
}) {
  const { t } = useTranslation('page_team')
  const steps = useMemo(
    () => rotationWords(tried.text, names),
    [tried.text, names]
  )
  const { dps, low, first } = tried
  const gain = yours && dps ? dps / yours - 1 : undefined
  return (
    <Box
      sx={{
        display: { xs: wide ? 'none' : 'flex', sm: 'flex' },
        alignItems: 'center',
        gap: 1,
        minWidth: 0,
      }}
    >
      <Box sx={{ flex: 1, minWidth: 0, opacity: dps ? 0.9 : 0.5 }}>
        <RotationView
          steps={steps}
          from={first ? undefined : from}
          oneLine
          compact
        />
      </Box>
      <Typography
        sx={{
          ...type.label,
          ...numSx,
          whiteSpace: 'nowrap',
          color: !dps
            ? 'text.disabled'
            : gain !== undefined && gain > 1e-4
              ? 'success.main'
              : 'text.secondary',
        }}
      >
        {!dps
          ? low
            ? t('teamOpt.search.triedLower', 'lower DPS')
            : t('teamOpt.search.triedNotKept', "doesn't fit")
          : gain === undefined
            ? formatDamage(dps, true)
            : `${gain > 0 ? '+' : gain < 0 ? '−' : ''}${Math.abs(gain * 100).toFixed(1)}%`}
      </Typography>
    </Box>
  )
}

export function RotationView({
  steps,
  from,
  oneLine,
  compact,
}: {
  steps: readonly RotationWordStep[]
  /** The rotation it is compared with: its words that differ, marked */
  from?: readonly RotationWordStep[]
  /** On one line, cut at the end (a list that updates as it searches) */
  oneLine?: boolean
  /** Each member by its avatar only (its name as its label) */
  compact?: boolean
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
        ...(oneLine && {
          maskImage:
            'linear-gradient(to right, #000 calc(100% - 28px), transparent)',
        }),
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
              ...(oneLine ? { flexShrink: 0 } : { minWidth: 0 }),
            }}
          >
            <Box
              component="span"
              title={compact ? step.name : undefined}
              sx={{ display: 'inline-flex' }}
            >
              <MemberAvatar characterKey={step.characterKey} size={20} />
            </Box>
            <Box
              component="span"
              sx={{
                display: 'inline-flex',
                alignItems: 'baseline',
                flexWrap: oneLine ? 'nowrap' : 'wrap',
                columnGap: 0.625,
                rowGap: 0.25,
                minWidth: 0,
                whiteSpace: oneLine ? 'nowrap' : undefined,
              }}
            >
              {!compact && (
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
              )}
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
  checked,
  allowed,
}: {
  er: RotationCandidate['er']
  names: RotationMember[]
  funded: Partial<Record<CharacterKey, number>>
  /** Team optimize's builds (from the inventory), not KQM's */
  team: boolean
  /** Its builds are its own (they meet its needs): none marked against the run's */
  checked?: boolean
  /** Needs not marked up to these (your rotation's: it already needs them) */
  allowed?: RotationCandidate['er']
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
        const over =
          !checked && need > Math.max(has, allowed?.[characterKey] ?? 0)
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
