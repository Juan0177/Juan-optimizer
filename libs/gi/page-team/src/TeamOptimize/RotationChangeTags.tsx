import type {
  RotationCandidate,
  RotationChange,
} from '@genshin-optimizer/engine/optimizers/rotation'
import { rotationChanges } from '@genshin-optimizer/engine/optimizers/rotation'
import type {
  RotationMember,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { alpha, Box } from '@mui/material'
import type { TFunction } from 'i18next'
import { memo, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { numSx, tokens } from './ui'

/** A Burst cadence as a player reads it */
const cadenceText = (t: TFunction, mode: string) =>
  mode === 'Q?'
    ? t('teamOpt.search.cadenceOptional', 'when ready')
    : mode === '-'
      ? t('teamOpt.search.cadenceNone', 'left out')
      : t('teamOpt.search.cadenceEvery', 'every rotation')

type ChangeItem = {
  characterKey?: CharacterKey
  text: string
  /** An Energy Recharge need that moved (`freed`: down) */
  er?: true
  freed?: boolean
}

/** A member's words, every visit in order */
const wordsOf = (steps: readonly RotationWordStep[], key: CharacterKey) =>
  steps.filter((s) => s.characterKey === key).flatMap((s) => s.words)

const isBurst = (word: string) => /^Q(?![a-z])/i.test(word)

/**
 * How a member's words change, from the longest run they share: words added (with the word they
 * come before, or after at the end), dropped, or one swapped for another
 */
export function wordChanges(
  from: readonly string[],
  to: readonly string[]
): (
  | { kind: 'add'; words: string[]; before?: string; after?: string }
  | { kind: 'drop'; words: string[] }
  | { kind: 'swap'; from: string[]; to: string[] }
)[] {
  const n = from.length
  const m = to.length
  const run = Array.from({ length: n + 1 }, () =>
    new Array<number>(m + 1).fill(0)
  )
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      run[i][j] =
        from[i] === to[j]
          ? run[i + 1][j + 1] + 1
          : Math.max(run[i + 1][j], run[i][j + 1])
  const seq: { op: '=' | '-' | '+'; word: string }[] = []
  let i = 0
  let j = 0
  while (i < n && j < m)
    if (from[i] === to[j]) {
      seq.push({ op: '=', word: from[i++] })
      j++
    } else if (run[i + 1][j] >= run[i][j + 1])
      seq.push({ op: '-', word: from[i++] })
    else seq.push({ op: '+', word: to[j++] })
  while (i < n) seq.push({ op: '-', word: from[i++] })
  while (j < m) seq.push({ op: '+', word: to[j++] })
  const out: ReturnType<typeof wordChanges> = []
  for (let k = 0; k < seq.length; ) {
    if (seq[k].op === '=') {
      k++
      continue
    }
    const start = k
    while (k < seq.length && seq[k].op !== '=') k++
    const part = seq.slice(start, k)
    const dropped = part.filter((p) => p.op === '-').map((p) => p.word)
    const added = part.filter((p) => p.op === '+').map((p) => p.word)
    if (dropped.length && added.length)
      out.push({ kind: 'swap', from: dropped, to: added })
    else if (dropped.length) out.push({ kind: 'drop', words: dropped })
    else
      out.push({
        kind: 'add',
        words: added,
        ...(k < seq.length
          ? { before: seq[k].word }
          : start > 0
            ? { after: seq[start - 1].word }
            : {}),
      })
  }
  return out
}

/**
 * A rotation's changes from yours, member by member and without the member's name (the row shows
 * it): the order, a member's visits and Burst cadence, then the words added, dropped or swapped
 * (its skills and kit options too, which `rotationChanges` doesn't tell apart), then Energy
 * Recharge needs that moved
 */
export function changeItems(
  t: TFunction,
  changes: readonly RotationChange[],
  yourSteps: readonly RotationWordStep[],
  steps: readonly RotationWordStep[]
): ChangeItem[] {
  const items: ChangeItem[] = []
  if (changes.some((c) => c.kind === 'order'))
    items.push({ text: t('teamOpt.search.changeOrder', 'Another order') })
  const members: CharacterKey[] = []
  for (const s of [...steps, ...yourSteps])
    if (!members.includes(s.characterKey)) members.push(s.characterKey)
  const words = (list: string[]) => list.join(' ')
  for (const key of members) {
    const visits = changes.find(
      (c) => c.kind === 'visits' && c.characterKey === key
    )
    const cadence = changes.find(
      (c) => c.kind === 'cadence' && c.characterKey === key
    )
    if (visits?.kind === 'visits')
      items.push({
        characterKey: key,
        text: t('teamOpt.search.itemVisits', {
          defaultValue: 'On the field {{from}} → {{to}} times',
          from: visits.from,
          to: visits.to,
        }),
      })
    if (cadence?.kind === 'cadence')
      items.push({
        characterKey: key,
        text: t('teamOpt.search.itemCadence', {
          defaultValue: 'Burst {{cadence}}',
          cadence: cadenceText(t, cadence.to),
        }),
      })
    // (a visit more or less is its words: told by the visits)
    if (visits) continue
    for (const c of wordChanges(wordsOf(yourSteps, key), wordsOf(steps, key))) {
      if (
        cadence &&
        (c.kind === 'swap' ? [...c.from, ...c.to] : c.words).every(isBurst)
      )
        continue
      items.push({
        characterKey: key,
        text:
          c.kind === 'swap'
            ? `${words(c.from)} → ${words(c.to)}`
            : c.kind === 'drop'
              ? t('teamOpt.search.itemDrop', {
                  defaultValue: 'Drops {{words}}',
                  words: words(c.words),
                })
              : c.before
                ? t('teamOpt.search.itemAddBefore', {
                    defaultValue: 'Adds {{words}} before {{next}}',
                    words: words(c.words),
                    next: c.before,
                  })
                : c.after
                  ? t('teamOpt.search.itemAddAfter', {
                      defaultValue: 'Adds {{words}} after {{prev}}',
                      words: words(c.words),
                      prev: c.after,
                    })
                  : t('teamOpt.search.itemAdd', {
                      defaultValue: 'Adds {{words}}',
                      words: words(c.words),
                    }),
      })
    }
  }
  for (const c of changes)
    if (c.kind === 'er')
      items.push({
        characterKey: c.characterKey,
        er: true,
        freed: c.to < c.from,
        text: t('teamOpt.search.itemEr', {
          defaultValue: 'ER {{from}} → {{to}}%',
          from: Math.round(c.from),
          to: Math.round(c.to),
        }),
      })
  return items
}

/**
 * A rotation's changes from yours in one line, for its row: the member it changes first, its
 * first two changes ("+N" for the rest), another member's with its name, Energy Recharge only when
 * nothing else changes (`more`: it changes more than the line shows)
 */
export function useChangeSummary(
  candidate: RotationCandidate,
  steps: readonly RotationWordStep[],
  yours: RotationCandidate,
  yourSteps: readonly RotationWordStep[],
  names: readonly RotationMember[]
): {
  text: string
  characterKey?: CharacterKey
  more: boolean
  /** Every change, each with its member's name (`er`: an Energy Recharge need that moved) */
  tags: { text: string; er?: true; freed?: boolean }[]
} {
  const { t } = useTranslation('page_team')
  return useMemo(() => {
    const items = changeItems(
      t,
      rotationChanges(
        { steps: yourSteps, er: yours.er },
        { steps, er: candidate.er }
      ),
      yourSteps,
      steps
    )
    // (a member's own changes lead; the order after them, Energy Recharge only alone)
    const main = items.filter((i) => !i.er)
    const pool = (main.length ? main : items)
      .slice()
      .sort((a, b) => Number(!a.characterKey) - Number(!b.characterKey))
    const shown = pool.slice(0, 2)
    const lead = shown.find((i) => i.characterKey)?.characterKey
    const nameOf = (key: CharacterKey) =>
      names.find((n) => n.characterKey === key)?.name ?? key
    return {
      text:
        shown
          .map((i) =>
            i.characterKey && i.characterKey !== lead
              ? `${nameOf(i.characterKey)}: ${i.text}`
              : i.text
          )
          .join(' · ') +
        (pool.length > shown.length ? ` +${pool.length - shown.length}` : ''),
      characterKey: lead,
      more: items.length > shown.length,
      tags: items.map((i) => ({
        text: i.characterKey ? `${nameOf(i.characterKey)}: ${i.text}` : i.text,
        er: i.er,
        freed: i.freed,
      })),
    }
  }, [t, candidate.er, steps, yours.er, yourSteps, names])
}

/** Every change a rotation makes from yours, one tag each (ER it frees tinted) */
export const ChangeTags = memo(function ChangeTags({
  tags,
}: {
  tags: { text: string; freed?: boolean }[]
}) {
  if (!tags.length) return null
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
      {tags.map(({ text, freed }) => (
        <Box
          key={text}
          component="span"
          sx={{
            ...numSx,
            px: 0.75,
            py: 0.125,
            borderRadius: 999,
            fontSize: 11.5,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            color: 'text.secondary',
            border: `1px solid ${tokens.hairlineStrong}`,
            bgcolor: freed ? alpha(giTokens.gold, 0.08) : 'transparent',
          }}
        >
          {text}
        </Box>
      ))}
    </Box>
  )
})
