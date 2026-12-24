import { NumberInputLazy } from '@genshin-optimizer/common/ui'
import { clamp, getUnitStr } from '@genshin-optimizer/common/util'
import { artMaxLevel, type SubstatKey } from '@genshin-optimizer/gi/consts'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import { statName } from '@genshin-optimizer/gi/ui'
import { artFigureText, getSubstatValue } from '@genshin-optimizer/gi/util'
import { Box, InputAdornment, Slider, Tooltip, Typography } from '@mui/material'
import { useCallback, useContext, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BuildTcContext } from '../../../../BuildTcContext'
import { numSx } from '../../../../TeamOptimize/ui'
import { fieldSx } from '../fieldSx'
import { RollsField } from './RollsField'

/** The columns of the substat rows: the stat, its total, its rolls, their value */
export const substatRowSx = {
  display: 'grid',
  gridTemplateColumns: {
    xs: 'minmax(0, 1fr) 80px 102px',
    sm: 'minmax(0, 1fr) 84px 108px 48px',
  },
  alignItems: 'center',
  columnGap: 1,
} as const

export function ArtifactSubstatEditor({
  statKey,
  disabled = false,
  detailed = true,
}: {
  statKey: SubstatKey
  disabled?: boolean
  /** Also the slider and the roll limit */
  detailed?: boolean
}) {
  const { t } = useTranslation('page_character')
  const {
    buildTc: {
      artifact: {
        slots,
        substats: { type: substatsType, stats: substats, rarity },
      },
      optimization: { maxSubstats },
    },
    setBuildTc,
  } = useContext(BuildTcContext)
  const mainStatKeys = Object.values(slots).map((s) => s.statKey)
  const value = substats[statKey]
  const setValue = useCallback(
    (v: number) => {
      setBuildTc((charTC) => {
        const old = charTC.artifact.substats.stats[statKey]
        charTC.artifact.substats.stats[statKey] = v
        const statDiff = Math.round(
          (old - v) /
            getSubstatValue(
              statKey,
              charTC.artifact.substats.rarity,
              charTC.artifact.substats.type
            )
        )
        charTC.optimization.distributedSubstats = clamp(
          charTC.optimization.distributedSubstats + statDiff,
          0,
          45
        )
      })
    },
    [setBuildTc, statKey]
  )
  const maxSubstat = maxSubstats[statKey]
  const setMaxSubstat = useCallback(
    (v: number) => {
      setBuildTc((charTC) => {
        charTC.optimization.maxSubstats[statKey] = v
      })
    },
    [setBuildTc, statKey]
  )
  const substatValue = getSubstatValue(statKey, rarity, substatsType)
  const [rolls, setRolls] = useState(() => value / substatValue)
  useEffect(() => setRolls(value / substatValue), [value, substatValue])

  const unit = getUnitStr(statKey)
  const displayValue = rolls * substatValue
  const label = `${statName(statKey)}${unit}`

  const rv = ((rolls * substatValue) / getSubstatValue(statKey)) * 100
  const numMains = mainStatKeys.reduce(
    (t, ms) => t + (ms === statKey ? 1 : 0),
    0
  )
  const maxRolls = (5 - numMains) * (artMaxLevel[rarity] / 4 + 1)
  // 0.0001 to nudge float comparasion
  const invalid = rolls - 0.0001 > maxRolls
  const setRValue = useCallback(
    (r: number) => setValue(r * substatValue),
    [setValue, substatValue]
  )
  const total = Number.parseFloat(displayValue.toFixed(2))
  const most = t(
    numMains ? 'tabTheorycraft.maxRollsMain' : 'tabTheorycraft.maxRolls',
    { value: maxRolls }
  )

  return (
    <Box sx={{ py: 0.375 }}>
      <Box sx={substatRowSx}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.75,
            minWidth: 0,
            color: total ? 'text.primary' : 'text.secondary',
          }}
        >
          <StatIcon statKey={statKey} iconProps={{ sx: { fontSize: 18 } }} />
          <Typography noWrap sx={{ fontSize: 13.5, fontWeight: 550 }}>
            {label}
          </Typography>
        </Box>
        <NumberInputLazy
          disabled={disabled}
          float={unit === '%'}
          value={total}
          onChange={(v) => v !== total && setValue(v)}
          size="small"
          sx={fieldSx}
          inputProps={{
            'aria-label': label,
            inputMode: unit === '%' ? 'decimal' : 'numeric',
            min: 0,
            max: unit === '%' ? 9999 : 999999,
          }}
          InputProps={{
            endAdornment: unit && (
              <InputAdornment position="end">{unit}</InputAdornment>
            ),
          }}
        />
        <RollsField
          rolls={rolls}
          label={t('tabTheorycraft.rollsOf', {
            defaultValue: '{{stat}} rolls',
            stat: label,
          })}
          over={invalid}
          disabled={disabled}
          onChange={setRValue}
        />
        <Tooltip
          arrow
          placement="top"
          title={
            <>
              {t('tabTheorycraft.oneRoll', {
                defaultValue: 'One roll: {{value}}.',
                value: `${artFigureText(substatValue, unit)}${unit}`,
              })}{' '}
              {most}
            </>
          }
        >
          <Typography
            sx={{
              display: { xs: 'none', sm: 'block' },
              fontSize: 12.5,
              textAlign: 'right',
              color: invalid ? 'warning.main' : 'text.secondary',
              ...numSx,
            }}
          >
            {rv.toFixed()}%
          </Typography>
        </Tooltip>
      </Box>
      {detailed && (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) 92px',
            alignItems: 'center',
            columnGap: 2,
            pl: 1,
            pt: 0.25,
            pb: 0.5,
          }}
        >
          <Slider
            size="small"
            value={rolls}
            max={Math.min(maxRolls, maxSubstat)}
            min={0}
            step={1}
            marks
            valueLabelDisplay="auto"
            onChange={(_e, v) => setRolls(v as number)}
            onChangeCommitted={(_e, v) => setRValue(v as number)}
            disabled={disabled}
            aria-label={label}
          />
          <NumberInputLazy
            value={maxSubstat}
            onChange={(v) => v !== maxSubstat && setMaxSubstat(v)}
            size="small"
            disabled={disabled}
            sx={[
              fieldSx,
              // 0.0001 to nudge float comparasion
              rolls - 0.0001 > maxSubstat && {
                '& .MuiInputBase-input': { color: 'error.main' },
              },
            ]}
            inputProps={{
              min: 0,
              max: 99, // 3 digits aren't visible
              'aria-label': `${label} ${t('tabTheorycraft.substat.max')}`,
            }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  {t('tabTheorycraft.substat.max')}
                </InputAdornment>
              ),
            }}
          />
        </Box>
      )}
    </Box>
  )
}
