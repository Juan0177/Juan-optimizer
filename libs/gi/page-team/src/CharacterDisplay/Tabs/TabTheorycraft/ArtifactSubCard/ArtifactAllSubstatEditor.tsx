import { NumberInputLazy, usePrev } from '@genshin-optimizer/common/ui'
import { clamp, objMap } from '@genshin-optimizer/common/util'
import { artSubstatRollData } from '@genshin-optimizer/gi/consts'
import type { BuildTc } from '@genshin-optimizer/gi/db'
import { getSubstatValue } from '@genshin-optimizer/gi/util'
import { Box, InputAdornment, Slider } from '@mui/material'
import { useContext, useDeferredValue, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BuildTcContext } from '../../../../BuildTcContext'
import { hairline } from '../../../../TeamOptimize/ui'
import { fieldSx } from '../fieldSx'

function getMinRoll(charTC: BuildTc) {
  const {
    artifact: {
      substats: { stats, rarity, type },
    },
  } = charTC
  return Math.floor(
    Math.min(
      ...Object.entries(stats).map(
        ([k, v]) => v / getSubstatValue(k, rarity, type)
      )
    )
  )
}
function getMinMax(buildTc: BuildTc) {
  return Math.floor(
    Math.min(...Object.values(buildTc.optimization.maxSubstats))
  )
}
export function ArtifactAllSubstatEditor({
  disabled = false,
}: {
  disabled?: boolean
}) {
  const { t } = useTranslation('page_character')
  const { buildTc, setBuildTc } = useContext(BuildTcContext)
  // Encapsulate the values in an array so that changes to the same number still trigger useEffects
  const [rollsData, setRolls] = useState(() => [getMinRoll(buildTc)])
  const [maxSubstatData, setMaxSubstat] = useState(() => [getMinMax(buildTc)])
  const [rolls] = rollsData
  const [maxSubstat] = maxSubstatData
  const rollsDeferred = useDeferredValue(rollsData)
  if (usePrev(rollsDeferred) !== rollsDeferred) {
    setBuildTc((buildTc) => {
      const {
        artifact: {
          substats: { stats, type, rarity },
        },
      } = buildTc
      buildTc.artifact.substats.stats = objMap(stats, (val, statKey) => {
        const old = val
        const substatValue = getSubstatValue(statKey, rarity, type)
        const newVal = substatValue * rollsDeferred[0]

        const statDiff = Math.round(old / substatValue - rollsDeferred[0])
        buildTc.optimization.distributedSubstats = clamp(
          buildTc.optimization.distributedSubstats + statDiff,
          0,
          45
        )
        return newVal
      })
    })
  }

  const maxSubstatDeferred = useDeferredValue(maxSubstatData)
  if (usePrev(maxSubstatDeferred) !== maxSubstatDeferred) {
    setBuildTc((charTC) => {
      charTC.optimization.maxSubstats = objMap(
        charTC.optimization.maxSubstats,
        (_val, _statKey) => maxSubstatDeferred[0]
      )
    })
  }

  const maxRollsPerSub =
    (artSubstatRollData[buildTc.artifact.substats.rarity].numUpgrades + 1) * 5
  // 0.0001 to nudge float comparasion
  const invalid = (rolls ?? 0 - 0.0001) > maxRollsPerSub

  const field = (
    label: string,
    value: number,
    onChange: (v: number) => void,
    over: boolean
  ) => (
    <NumberInputLazy
      value={value}
      float
      onChange={(v) => v !== value && onChange(v)}
      size="small"
      disabled={disabled}
      sx={[
        fieldSx,
        over && { '& .MuiInputBase-input': { color: 'warning.main' } },
      ]}
      inputProps={{ min: 0, max: 99, 'aria-label': label }}
      InputProps={{
        startAdornment: (
          <InputAdornment position="start">{label}</InputAdornment>
        ),
      }}
    />
  )
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) 96px 92px',
        alignItems: 'center',
        columnGap: 2,
        pl: 1,
        pb: 0.75,
        borderBottom: hairline,
      }}
    >
      <Slider
        size="small"
        value={rolls ?? 0}
        max={maxRollsPerSub}
        min={0}
        step={1}
        marks
        valueLabelDisplay="auto"
        onChange={(_e, v) => setRolls([v as number])}
        onChangeCommitted={(_e, v) => setRolls([v as number])}
        disabled={disabled}
        aria-label={t('tabTheorycraft.all.rolls')}
      />
      {field(
        t('tabTheorycraft.all.rolls'),
        Number.parseFloat((rolls ?? 0).toFixed(2)),
        (v) => setRolls([v]),
        !!rolls && invalid
      )}
      {field(
        t('tabTheorycraft.all.max'),
        maxSubstat ?? 0,
        (v) => setMaxSubstat([v]),
        (maxSubstat ?? 0) > maxRollsPerSub
      )}
    </Box>
  )
}
