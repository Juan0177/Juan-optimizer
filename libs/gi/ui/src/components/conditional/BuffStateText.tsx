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

/** What has a buff in its state: for one the rotation times, how many of the hits have it so */
export function buffStateTip(
  t: TFunction<'page_team'>,
  { automatic, byHand, onPage }: MemberPageState,
  several: boolean
) {
  if (byHand && onPage)
    return t(
      'buffState.setOnPage',
      'Set by hand under Team buffs on the Optimize tab.'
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
    case undefined:
      return t('buffState.noRotation', 'Off: no rotation says when it is on.')
  }
  const { value, share = 1 } = automatic
  if (!value)
    return share > 0.995
      ? t(
          'buffState.autoNever',
          'From the rotation: none of this character’s hits have it.'
        )
      : t('buffState.autoOff', {
          defaultValue:
            'From the rotation: {{share}} of this character’s hits don’t have it.',
          share: percent(share),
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
        share: percent(share),
      })
}

/** (the rotation can have a state the sheet does not list, as 52 Resolve stacks) */
export const buffStateName = (options: readonly BuffOption[], value: string) =>
  options.find((o) => o.value === value)?.name ?? value

/** The state a buff is in, and on hover what decides it */
export function BuffStateText({
  options,
  state,
}: {
  options: readonly BuffOption[]
  state: MemberPageState
}) {
  const { t } = useTranslation('page_team')
  const { value } = state
  const several = options.length > 1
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
          alignItems: 'baseline',
          gap: 0.75,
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
