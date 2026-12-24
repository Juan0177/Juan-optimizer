import { clamp } from '@genshin-optimizer/common/util'
import {
  type AscensionKey,
  ambiguousLevel,
  ambiguousLevelLow,
  ascensionMaxLevel,
  ascensionMaxLevelLow,
  maxLevel,
  maxLevelLow,
  milestoneLevels,
  milestoneLevelsLow,
} from '@genshin-optimizer/gi/consts'
import { MenuItem } from '@mui/material'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { levelShort } from '../../util/statName'
import { LevelFields } from '../LevelFields'

export function WeaponLevelSelect({
  level,
  ascension,
  setBoth,
  useLow = false,
  disabled = false,
}: {
  level: number
  ascension: AscensionKey
  setBoth: (action: { level?: number; ascension?: AscensionKey }) => void
  useLow?: boolean
  disabled?: boolean
}) {
  const { t } = useTranslation('ui')
  const ascensionMaxLevels = useLow ? ascensionMaxLevelLow : ascensionMaxLevel
  const setLevel = useCallback(
    (level = 1) => {
      level = clamp(level, 1, useLow ? maxLevelLow : maxLevel)
      const ascension = ascensionMaxLevels.findIndex(
        (ascenML) => level <= ascenML
      ) as AscensionKey
      setBoth({ level, ascension })
    },
    [setBoth, ascensionMaxLevels, useLow]
  )
  const setAscension = useCallback(() => {
    const lowerAscension = ascensionMaxLevels.findIndex(
      (ascenML) => level !== 90 && level === ascenML
    ) as AscensionKey
    if (ascension === lowerAscension)
      setBoth({ ascension: (ascension + 1) as AscensionKey })
    else setBoth({ ascension: lowerAscension })
  }, [setBoth, ascensionMaxLevels, ascension, level])
  const canAscend = useLow
    ? ambiguousLevelLow(level)
    : ambiguousLevel(level, maxLevel)
  const milestones: readonly (readonly [number, AscensionKey])[] = useLow
    ? milestoneLevelsLow
    : milestoneLevels
  const presets = milestones.map(([lv, as]) => (
    <MenuItem
      key={`${lv}/${as}`}
      selected={lv === level && as === ascension}
      disabled={lv === level && as === ascension}
      onClick={() => setBoth({ level: lv, ascension: as })}
    >
      {lv === ascensionMaxLevels[as]
        ? `${levelShort()} ${lv}`
        : `${levelShort()} ${lv}/${ascensionMaxLevels[as]}`}
    </MenuItem>
  ))
  return (
    <LevelFields
      id="direct-stats-weapon-presets"
      label={t('weaponLevel', 'Weapon level')}
      level={level}
      max={ascensionMaxLevels[ascension] ?? level}
      highest={useLow ? maxLevelLow : maxLevel}
      onLevel={setLevel}
      onAscend={canAscend ? setAscension : undefined}
      ascendLabel={t(
        'weaponAscensionToggle',
        'Toggle weapon ascension at level {{level}}',
        { level }
      )}
      disabled={disabled}
    >
      {presets}
    </LevelFields>
  )
}
