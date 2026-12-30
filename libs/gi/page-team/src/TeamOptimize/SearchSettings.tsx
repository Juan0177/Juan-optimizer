import type { RotationMember } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { Box, Typography } from '@mui/material'
import type { TFunction } from 'i18next'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { MemberAvatar } from './MemberAvatar'
import { laneColor } from './RotationTimeline'
import { Segmented, type } from './ui'

/** A setting: its name over its control */
export function Setting({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <Box sx={{ display: 'grid', gridTemplateRows: 'auto 1fr', gap: 0.75 }}>
      <Typography sx={type.label}>{label}</Typography>
      {children}
    </Box>
  )
}

/** Who plays on the field in the rotations a search tries */
export function MainDpsSetting({
  names,
  main,
  onMain,
  disabled,
}: {
  names: readonly RotationMember[]
  main: CharacterKey
  onMain: (main: CharacterKey) => void
  disabled?: boolean
}) {
  const { t } = useTranslation('page_team')
  return (
    <Box sx={{ display: 'grid', gap: 0.75 }}>
      <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
        <Typography sx={{ ...type.label, flexGrow: 1 }}>
          {t('teamOpt.search.mainDps', 'Main DPS')}
        </Typography>
        <Box
          component="span"
          sx={(theme) => ({
            color: laneColor(theme, main),
            fontSize: 12.5,
            fontWeight: 650,
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          })}
        >
          {names.find((n) => n.characterKey === main)?.name}
        </Box>
      </Box>
      <Segmented
        size="small"
        value={main}
        onChange={onMain}
        aria-label={t('teamOpt.search.mainDps', 'Main DPS')}
        fullWidth
        options={names.map(({ characterKey, name }) => ({
          value: characterKey,
          label: (
            <Box component="span" sx={{ display: 'inline-flex', py: 0.5 }}>
              <MemberAvatar characterKey={characterKey} size={30} />
            </Box>
          ),
          ariaLabel: name,
          tip: t('teamOpt.search.mainDpsTip', {
            defaultValue: '{{name}} attacks on the field, the others support',
            name,
          }),
          disabled,
        }))}
      />
    </Box>
  )
}

export const budgetText = (t: TFunction, s: number) =>
  s < 60
    ? `${s} s`
    : t('page_team:teamOpt.search.minutes', {
        defaultValue: '{{n}} min',
        n: s / 60,
      })

/** How long a rotation a search finds may be (s; 0: any length) */
export function LongestSetting({
  length,
  lengths,
  onLength,
  disabled,
}: {
  length: number
  lengths: readonly number[]
  onLength: (length: number) => void
  disabled?: boolean
}) {
  const { t } = useTranslation('page_team')
  const name = t('teamOpt.search.longest', 'Longest rotation')
  return (
    <Setting label={name}>
      <Segmented
        size="small"
        value={length}
        onChange={onLength}
        aria-label={name}
        fullWidth
        options={lengths.map((s) => ({
          value: s,
          label: s ? budgetText(t, s) : t('teamOpt.search.longestAny', 'Any'),
          tip: s
            ? undefined
            : t(
                'teamOpt.search.longestAnyTip',
                'However long: what it finds can then be two slightly different rounds of one rotation'
              ),
          disabled,
        }))}
      />
    </Setting>
  )
}

/** How long a search may take */
export function TimeLimitSetting({
  label,
  budget,
  budgets,
  onBudget,
  disabled,
}: {
  label?: string
  budget: number
  budgets: readonly number[]
  onBudget: (budget: number) => void
  disabled?: boolean
}) {
  const { t } = useTranslation('page_team')
  const name = label ?? t('teamOpt.search.budget', 'Time limit')
  return (
    <Setting label={name}>
      <Segmented
        size="small"
        value={budget}
        onChange={onBudget}
        aria-label={name}
        fullWidth
        options={budgets.map((s) => ({
          value: s,
          label: budgetText(t, s),
          disabled,
        }))}
      />
    </Setting>
  )
}
