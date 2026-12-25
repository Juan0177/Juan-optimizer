// juanlab: find the best teams, how many rolls the generated TC builds get
import type { KqmStandardKey } from '@genshin-optimizer/gi/consts'
import { kqmCustomRollRange } from '@genshin-optimizer/gi/consts'
import { kqmStandardOf } from '@genshin-optimizer/gi/solver'
import { Box, MenuItem, TextField } from '@mui/material'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { kqmStandardMenuItems, kqmStandardName } from '../KqmStandard'
import { numSx } from '../ui'
import type { RollChoice } from './rollChoice'
import { rollChoiceStandard, standardRolls } from './rollChoice'
import type { MainRolls } from './usefulRolls'

const MAIN = 'main'
const CUSTOM = 'custom'
const { min, max } = kqmCustomRollRange
const inRange = (rolls: number) => Math.min(max, Math.max(min, rolls))

/** "Same as the main" (when its rolls are known, or `plainMain`), KQM TC's own standards, or a number */
export function RollsSelect({
  choice,
  mainRolls,
  plainMain,
  disabled,
  onChange,
}: {
  choice: RollChoice
  mainRolls?: MainRolls
  /** Several mains, each team by its own's rolls: "Same as the main" has no number */
  plainMain?: boolean
  disabled?: boolean
  onChange: (choice: RollChoice) => void
}) {
  const { t } = useTranslation('juanlab')
  const { t: tPage } = useTranslation('page_team')
  const likeMain = plainMain
    ? t('bestTeams.stygian.likeMain')
    : mainRolls && t('bestTeams.likeMain', { n: mainRolls.rolls })
  const pick = (value: string) => {
    if (value === MAIN) onChange({ kind: 'main' })
    else if (value === CUSTOM)
      // (from what was chosen before)
      onChange({
        kind: 'custom',
        rolls: inRange(
          standardRolls(
            // (as a search does for a main whose rolls are not known)
            choice.kind === 'main' && !mainRolls
              ? kqmStandardOf('good')
              : rollChoiceStandard(choice, mainRolls),
            mainRolls?.useful.length ?? 0
          )
        ),
      })
    else onChange({ kind: 'standard', key: value as KqmStandardKey })
  }
  return (
    <Box sx={{ display: 'flex', gap: 1 }}>
      <TextField
        select
        size="small"
        disabled={disabled}
        value={choice.kind === 'standard' ? choice.key : choice.kind}
        onChange={(e) => pick(e.target.value)}
        SelectProps={{
          renderValue: (v) =>
            v === MAIN
              ? likeMain
              : v === CUSTOM
                ? t('bestTeams.custom')
                : kqmStandardName(tPage, v as KqmStandardKey),
        }}
        inputProps={{ 'aria-label': t('bestTeams.tcRolls') }}
        sx={{
          flex: 1,
          minWidth: 0,
          '& .MuiInputBase-root': { height: 40, fontSize: 14, ...numSx },
        }}
      >
        {likeMain && <MenuItem value={MAIN}>{likeMain}</MenuItem>}
        {kqmStandardMenuItems(tPage, { custom: false })}
        <MenuItem value={CUSTOM}>{t('bestTeams.custom')}</MenuItem>
      </TextField>
      {choice.kind === 'custom' && (
        <CustomRolls
          rolls={choice.rolls}
          disabled={disabled}
          onChange={(rolls) => onChange({ kind: 'custom', rolls })}
        />
      )}
    </Box>
  )
}

/** Its number: taken as soon as it is a valid one, brought into the range on leaving the field */
function CustomRolls({
  rolls,
  disabled,
  onChange,
}: {
  rolls: number
  disabled?: boolean
  onChange: (rolls: number) => void
}) {
  const { t } = useTranslation('juanlab')
  const [text, setText] = useState(`${rolls}`)
  useEffect(() => setText(`${rolls}`), [rolls])
  const typed = Number(text)
  const valid =
    !!text.trim() && Number.isInteger(typed) && typed === inRange(typed)
  return (
    <TextField
      size="small"
      type="number"
      disabled={disabled}
      value={text}
      error={!valid}
      onChange={(e) => {
        setText(e.target.value)
        const next = Number(e.target.value)
        if (e.target.value && Number.isInteger(next) && next === inRange(next))
          onChange(next)
      }}
      onBlur={() => {
        if (valid) return
        const next = text.trim() ? inRange(Math.round(typed)) : rolls
        setText(`${next}`)
        if (next !== rolls) onChange(next)
      }}
      inputProps={{
        min,
        max,
        step: 1,
        inputMode: 'numeric',
        'aria-label': t('bestTeams.customRolls'),
        title: t('bestTeams.customRolls'),
      }}
      sx={{
        width: 84,
        flexShrink: 0,
        '& .MuiInputBase-root': { height: 40, fontSize: 14, ...numSx },
        '& input': { textAlign: 'right' },
      }}
    />
  )
}
