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

const changeText = (
  t: TFunction,
  change: RotationChange,
  nameOf: (change: Exclude<RotationChange, { kind: 'order' }>) => string
) => {
  switch (change.kind) {
    case 'order':
      return t('teamOpt.search.changeOrder', 'Another order')
    case 'visits':
      return t('teamOpt.search.changeVisits', {
        defaultValue: '{{name}} on the field {{from}} → {{to}} times',
        name: nameOf(change),
        from: change.from,
        to: change.to,
      })
    case 'cadence':
      return t('teamOpt.search.changeCadence', {
        defaultValue: '{{name}}’s Burst {{cadence}}',
        name: nameOf(change),
        cadence: cadenceText(t, change.to),
      })
    case 'attacks':
      return t('teamOpt.search.changeAttacks', {
        defaultValue: '{{name}}’s attacks',
        name: nameOf(change),
      })
    case 'er':
      return t('teamOpt.search.changeEr', {
        defaultValue: '{{name}} ER {{from}} → {{to}}%',
        name: nameOf(change),
        from: change.from,
        to: change.to,
      })
  }
}

/**
 * A rotation's changes from yours in one line, for its row: its first two changes besides
 * Energy Recharge (else its ER changes), "+N" for the rest, and the member it changes first
 * (`more`: it changes more than the line shows)
 */
export function useChangeSummary(
  candidate: RotationCandidate,
  steps: readonly RotationWordStep[],
  yours: RotationCandidate,
  yourSteps: readonly RotationWordStep[],
  names: readonly RotationMember[]
): { text: string; characterKey?: CharacterKey; more: boolean } {
  const { t } = useTranslation('page_team')
  return useMemo(() => {
    const changes = rotationChanges(
      { steps: yourSteps, er: yours.er },
      { steps, er: candidate.er }
    )
    const nameOf = ({
      characterKey,
    }: Exclude<RotationChange, { kind: 'order' }>) =>
      names.find((n) => n.characterKey === characterKey)?.name ?? characterKey
    const main = changes.filter((c) => c.kind !== 'er')
    const shown = (main.length ? main : changes).slice(0, 2)
    const rest = (main.length ? main : changes).length - shown.length
    const first = changes.find(
      (c): c is Exclude<RotationChange, { kind: 'order' }> => c.kind !== 'order'
    )
    return {
      text:
        shown.map((c) => changeText(t, c, nameOf)).join(' · ') +
        (rest > 0 ? ` +${rest}` : ''),
      characterKey: first?.characterKey,
      more: changes.length > shown.length,
    }
  }, [t, candidate.er, steps, yours.er, yourSteps, names])
}

/**
 * What a rotation changes from yours (`rotationChanges`), one tag each: the order, a member's
 * visits, Burst cadence or attacks, and Energy Recharge needs that moved
 */
export const RotationChangeTags = memo(function RotationChangeTags({
  candidate,
  steps,
  yours,
  yourSteps,
  names,
}: {
  candidate: RotationCandidate
  steps: readonly RotationWordStep[]
  yours: RotationCandidate
  yourSteps: readonly RotationWordStep[]
  names: readonly RotationMember[]
}) {
  const { t } = useTranslation('page_team')
  const changes = useMemo(
    () =>
      rotationChanges(
        { steps: yourSteps, er: yours.er },
        { steps, er: candidate.er }
      ),
    [yourSteps, yours.er, steps, candidate.er]
  )
  if (!changes.length) return null
  const nameOf = ({
    characterKey,
  }: Exclude<RotationChange, { kind: 'order' }>) =>
    names.find((n) => n.characterKey === characterKey)?.name ?? characterKey
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
      {changes.map((change) => {
        const text = changeText(t, change, nameOf)
        const freed = change.kind === 'er' && change.to < change.from
        return (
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
        )
      })}
    </Box>
  )
})
