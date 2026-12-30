import type { RotationCandidate } from '@genshin-optimizer/engine/optimizers/rotation'
import { openerParts } from '@genshin-optimizer/engine/optimizers/rotation'
import type {
  RotationMember,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { RotationPlayed } from '@genshin-optimizer/gi/rotation-search'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { alpha, Box } from '@mui/material'
import {
  Fragment,
  type RefObject,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react'
import { useTranslation } from 'react-i18next'
import { MemberAvatar } from './MemberAvatar'
import { Arrow, mono } from './RotationInline'
import { laneColor } from './RotationTimeline'
import { numSx, tokens, type } from './ui'

export const reducedMotion = () =>
  typeof window !== 'undefined' &&
  !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** A line cut where its box ends, fading out */
export const cutSx = {
  overflow: 'hidden',
  maskImage: 'linear-gradient(to right, #000 calc(100% - 28px), transparent)',
} as const

/** A rotation's key in a list: with another first rotation it is another one */
export const playedKey = ({ text, opener }: RotationPlayed) =>
  `${text} | ${opener?.counted ? '1st ' : ''}${opener?.text ?? ''}`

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

/** What a first rotation is told as: only what is set up before the rotation, or all of it */
export interface FirstTold {
  kind: 'setup' | 'first'
  steps: RotationWordStep[]
  /** What is set up first */
  setup: RotationWordStep[]
  /** The same for two rotations that begin alike, each with its own words */
  key: string
}

/** A rotation's first rotation (its opener) as it is told; undefined: it is the rotation itself */
export function firstTold(
  opener: string | undefined,
  rotation: readonly RotationWordStep[],
  names: readonly RotationMember[]
): FirstTold | undefined {
  if (!opener?.trim()) return undefined
  const { kind, setup, without, steps } = openerParts(
    rotationWords(opener, names),
    rotation
  )
  if (kind === 'own')
    return { kind: 'first', steps, setup, key: wordsRotationText(steps) }
  const key = [...[...without].sort(), wordsRotationText(setup)].join(' | ')
  if (without.length) return { kind: 'first', steps, setup, key }
  return setup.length ? { kind: 'setup', steps: setup, setup, key } : undefined
}

/** What a rotation's first rotation is called: only a setup before it, or one of its own */
export function FirstLabel({
  kind,
  changes,
}: {
  kind: FirstTold['kind']
  changes?: boolean
}) {
  const { t } = useTranslation('page_team')
  return (
    <Box
      component="span"
      sx={{
        fontSize: 12,
        fontWeight: 600,
        lineHeight: '18px',
        color: changes ? tokens.gold : 'text.secondary',
        whiteSpace: 'nowrap',
      }}
    >
      {kind === 'setup'
        ? t('teamOpt.search.firstSetup', 'Setup')
        : t('teamOpt.search.firstRotation', 'First rotation')}
    </Box>
  )
}

/** A rotation's first rotation, under it: smaller and dimmer, unless it is what `changes` */
export function FirstRotation({
  first,
  changes,
}: {
  first: FirstTold
  changes?: boolean
}) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'auto minmax(0, 1fr)',
        columnGap: 1,
        alignItems: 'start',
        minWidth: 0,
      }}
    >
      <FirstLabel kind={first.kind} changes={changes} />
      <RotationView steps={first.steps} compact small dim={!changes} />
    </Box>
  )
}

export function RotationView({
  steps,
  from,
  gone,
  oneLine,
  compact,
  small,
  dim,
}: {
  steps: readonly RotationWordStep[]
  /** The rotation it is compared with: its words that differ, marked */
  from?: readonly RotationWordStep[]
  /** Per step, which of its words are only that one's: struck through */
  gone?: readonly (readonly boolean[])[]
  /** On one line, as long as it is (its box cuts it: `cutSx`) */
  oneLine?: boolean
  /** Each member by its avatar only (its name as its label) */
  compact?: boolean
  /** Beside or under a rotation at its full size */
  small?: boolean
  dim?: boolean
}) {
  const { t } = useTranslation('page_team')
  const nameOf = ({ characterKey, name }: RotationWordStep) =>
    t(`charNames_gen:${characterKey}`, name)
  const changed = useMemo(
    () => from && changedWords(steps, from),
    [steps, from]
  )
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: oneLine ? 'nowrap' : 'wrap',
        flexShrink: oneLine ? 0 : undefined,
        alignItems: 'center',
        columnGap: small ? 0.625 : 0.75,
        rowGap: small ? 0.25 : 0.5,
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
              gap: small ? 0.5 : 0.625,
              ...(oneLine ? { flexShrink: 0 } : { minWidth: 0 }),
            }}
          >
            <Box
              component="span"
              title={compact ? nameOf(step) : undefined}
              sx={{ display: 'inline-flex', opacity: dim ? 0.8 : undefined }}
            >
              <MemberAvatar
                characterKey={step.characterKey}
                size={small ? 16 : 20}
              />
            </Box>
            <Box
              component="span"
              sx={{
                display: 'inline-flex',
                alignItems: 'baseline',
                flexWrap: oneLine ? 'nowrap' : 'wrap',
                columnGap: small ? 0.5 : 0.625,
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
                    fontSize: small ? 12.5 : 13.5,
                    whiteSpace: 'nowrap',
                  })}
                >
                  {nameOf(step)}
                </Box>
              )}
              {step.words.map((word, k) => (
                <Box
                  key={k}
                  component={gone?.[i]?.[k] ? 'del' : 'span'}
                  sx={{
                    fontFamily: mono,
                    fontSize: small ? 12 : 13.5,
                    lineHeight: small ? '18px' : undefined,
                    letterSpacing: '0.01em',
                    color: dim ? 'text.secondary' : 'text.primary',
                    // (a word your rotation doesn't have here: what this one changes)
                    ...(changed?.[i]?.[k] && {
                      color: tokens.gold,
                      fontWeight: 650,
                      px: 0.375,
                      mx: -0.375,
                      borderRadius: 0.75,
                      bgcolor: alpha(giTokens.gold, 0.14),
                    }),
                    ...(gone?.[i]?.[k] && {
                      color: 'text.secondary',
                      textDecorationThickness: '1.5px',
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

/** The Energy Recharge each member needs for a rotation (its own builds have it) */
export function ErLine({
  er,
  names,
}: {
  er: RotationCandidate['er']
  names: readonly RotationMember[]
}) {
  const { t } = useTranslation('page_team')
  if (!names.some(({ characterKey }) => er[characterKey] !== undefined))
    return null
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
        return (
          <Box
            key={characterKey}
            component="span"
            aria-label={name}
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.5,
              whiteSpace: 'nowrap',
            }}
          >
            <MemberAvatar characterKey={characterKey} size={16} />
            {Math.round(need)}%
          </Box>
        )
      })}
    </Box>
  )
}
