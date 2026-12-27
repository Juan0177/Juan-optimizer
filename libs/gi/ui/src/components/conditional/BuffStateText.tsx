import { SuspenseTooltip } from '@genshin-optimizer/common/ui'
import type { MemberPageState } from '@genshin-optimizer/engine/team'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { Box } from '@mui/material'
import type { TFunction } from 'i18next'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

/** A state a buff can be in */
export interface BuffOption {
  value: string
  name: ReactNode
}

const percent = (share: number) =>
  share > 0 && share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`
/** From this share on, it is every hit */
const ALL_HITS = 0.995

/** What has a buff in its state: for one the rotation times, how many of the hits have it so */
export function buffStateTip(
  t: TFunction<'page_team'>,
  { automatic, byHand, onPage }: MemberPageState,
  several: boolean
) {
  if (byHand && onPage)
    return t(
      'buffState.setForPages',
      'Set by hand. Change it under Team buffs.'
    )
  if (byHand || automatic.from === 'teamOpt')
    return t('buffState.setByHand', 'Set by hand on Team optimize.')
  switch (automatic.from) {
    case 'rule':
      return t(
        'buffState.autoRule',
        'Worked out from what the team attacks with.'
      )
    case 'enemyHp':
      return t(
        'buffState.autoEnemyHp',
        'By the enemy’s HP: give the enemy HP on Team optimize, and it counts for its part of the fight.'
      )
    case 'field':
      return t(
        'buffState.autoField',
        'Follows the Polestar Field, which is set by hand under Team buffs.'
      )
    case undefined:
      return t('buffState.noRotation', 'Off: no rotation says when it is on.')
  }
  const { value, share = 1, on } = automatic
  if (!value)
    return share > ALL_HITS
      ? t(
          'buffState.autoNever',
          'From the rotation: none of this character’s hits have it.'
        )
      : t('buffState.autoOff', {
          defaultValue:
            'From the rotation: {{share}} of this character’s hits don’t have it.',
          share: percent(share),
        })
  if (on && several)
    return t('buffState.autoAverage', {
      defaultValue:
        'From the rotation: {{share}} of this character’s hits have it. The number changes from hit to hit: this is about the average.',
      share: percent(on),
    })
  return several
    ? t('buffState.autoState', {
        defaultValue:
          'From the rotation: {{share}} of this character’s hits have it in this state.',
        share: percent(share),
      })
    : t('buffState.autoOn', {
        defaultValue:
          'From the rotation: {{share}} of this character’s hits have it.',
        share: percent(on ?? share),
      })
}

/** (the rotation can have a state the sheet does not list, as 52 Resolve stacks) */
export const buffStateName = (options: readonly BuffOption[], value: string) =>
  options.find((o) => o.value === value)?.name ?? value

/** The states to pick from: `options`, and those of `values` that are not among them, counts in order */
export function withStates(
  options: readonly BuffOption[],
  ...values: string[]
): readonly BuffOption[] {
  const more = [...new Set(values)].filter(
    (value) => value && !options.some((o) => o.value === value)
  )
  if (!more.length) return options
  const all = [...options, ...more.map((value) => ({ value, name: value }))]
  return all.some(({ value }) => Number.isNaN(+value))
    ? all
    : all.sort((a, b) => +a.value - +b.value)
}

/** The state a buff is in, for how many of the hits where not for all, and on hover what decides it */
export function BuffStateText({
  options,
  state,
}: {
  options: readonly BuffOption[]
  state: MemberPageState
}) {
  const { t } = useTranslation('page_team')
  const { value, automatic, byHand } = state
  const several = options.length > 1
  const share = !byHand && automatic.from === 'rotation' && automatic.share
  return (
    <SuspenseTooltip
      arrow
      title={buffStateTip(t, state, several)}
      enterDelay={400}
    >
      <Box
        component="span"
        sx={{
          display: 'inline-flex',
          flexWrap: 'wrap',
          alignItems: 'baseline',
          columnGap: 0.75,
          minWidth: 0,
          flexShrink: several ? 1 : 0,
          fontSize: 12.5,
          fontWeight: 600,
          lineHeight: 1.4,
          color: value ? 'text.primary' : 'text.secondary',
        }}
      >
        {!!value && <BuffOnDot />}
        {!value
          ? t('buffState.off', 'Off')
          : several
            ? buffStateName(options, value)
            : t('buffState.on', 'On')}
        {!!share && share <= ALL_HITS && (
          <>
            {' '}
            <Box
              component="span"
              sx={{ fontWeight: 450, color: 'text.secondary' }}
            >
              {automatic.on && several
                ? t('buffState.average', 'on average')
                : t('buffState.share', {
                    defaultValue: 'for {{share}} of hits',
                    share: percent(automatic.on ?? share),
                  })}
            </Box>
          </>
        )}
      </Box>
    </SuspenseTooltip>
  )
}

export const BuffOnDot = () => (
  <Box
    component="span"
    aria-hidden
    sx={{
      width: 6,
      height: 6,
      flexShrink: 0,
      alignSelf: 'center',
      borderRadius: '50%',
      bgcolor: giTokens.signal,
    }}
  />
)
