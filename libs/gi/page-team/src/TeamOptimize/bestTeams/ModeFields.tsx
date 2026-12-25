// juanlab: find the best teams, what the teams are made of: the mode, then the weapons of new TC builds or the free pieces
import { Box, FormControlLabel, Switch } from '@mui/material'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { FieldLabel, Segmented } from '../ui'
import { Field } from './DialogParts'
import type { BestTeamsMode, BestTeamsPrefs } from './prefs'
import { bestTeamsModes } from './prefs'

export function ModeFields({
  prefs: { mode = 'mixed', fill = false },
  disabled,
  weapons,
  onChange,
}: {
  prefs: Pick<BestTeamsPrefs, 'mode' | 'fill'>
  disabled: boolean
  /** The control of the weapon settings: only where TC builds are made */
  weapons: ReactNode
  onChange: (next: { mode?: BestTeamsMode; fill?: boolean }) => void
}) {
  const { t } = useTranslation('juanlab')
  const isMine = mode === 'mine'
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: {
          xs: 'minmax(0, 1fr)',
          sm: 'repeat(2, minmax(0, 1fr))',
        },
        columnGap: 2,
        rowGap: 0.5,
        flexShrink: 0,
      }}
    >
      <Field
        label={t('bestTeams.mode.label')}
        note={t(`bestTeams.mode.${mode}Note`)}
      >
        <Segmented
          fullWidth
          value={mode}
          onChange={(next) => onChange({ mode: next })}
          aria-label={t('bestTeams.mode.label')}
          options={bestTeamsModes.map((value) => ({
            value,
            disabled,
            label: t(`bestTeams.mode.${value}`),
          }))}
        />
      </Field>
      {isMine ? (
        <Field
          label={t('bestTeams.mode.unbuilt')}
          warning={fill}
          note={t(fill ? 'bestTeams.mode.fillSlow' : 'bestTeams.mode.fillOff')}
        >
          <FormControlLabel
            disabled={disabled}
            control={
              <Switch
                checked={fill}
                onChange={(_, on) => onChange({ fill: on })}
              />
            }
            label={t('bestTeams.mode.fill')}
            sx={{
              display: 'flex',
              width: 'fit-content',
              minHeight: 38,
              mr: 0,
              '& .MuiFormControlLabel-label': { fontSize: 14 },
            }}
          />
        </Field>
      ) : (
        <Box sx={{ minWidth: 0 }}>
          <FieldLabel tip={t('bestTeams.weapons.tip')} sx={{ mb: 0.5 }}>
            {t('bestTeams.weapons.label')}
          </FieldLabel>
          {weapons}
        </Box>
      )}
    </Box>
  )
}
