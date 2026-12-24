import { clamp } from '@genshin-optimizer/common/util'
import {
  type AscensionKey,
  ambiguousLevel,
  ambiguousLevelLow,
  ascensionMaxLevel,
  ascensionMaxLevelLow,
  charMaxLevel,
  getCharMaxLevel,
  maxLevelLow,
  milestoneLevels,
  milestoneLevelsLow,
} from '@genshin-optimizer/gi/consts'
import { MenuItem } from '@mui/material'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { levelShort } from '../../util/statName'
import { LevelFields } from '../LevelFields'

export function CharacterLevelSelect({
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
      level = clamp(level, 1, useLow ? maxLevelLow : charMaxLevel)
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
    : level !== 90 && ambiguousLevel(level, charMaxLevel)
  const milestones: readonly (readonly [number, AscensionKey])[] = useLow
    ? milestoneLevelsLow
    : milestoneLevels
  const presets = [
    ...[100, 95].map((lv) => (
      <MenuItem
        key={lv}
        selected={lv === level && 6 === ascension}
        disabled={lv === level && 6 === ascension}
        onClick={() => setBoth({ level: lv, ascension: 6 })}
      >
        {levelShort()} {lv}
      </MenuItem>
    )),
    ...milestones.map(([lv, as]) => {
      const selected = lv === level && as === ascension
      return (
        <MenuItem
          key={`${lv}/${as}`}
          selected={selected}
          disabled={selected}
          onClick={() => setBoth({ level: lv, ascension: as })}
        >
          {lv === ascensionMaxLevels[as]
            ? `${levelShort()} ${lv}`
            : `${levelShort()} ${lv}/${ascensionMaxLevels[as]}`}
        </MenuItem>
      )
    }),
  ]
  return (
    <LevelFields
      id="character-level-presets"
      label={t('characterLevel', 'Level')}
      level={level}
      max={getCharMaxLevel(level, ascension)}
      highest={useLow ? maxLevelLow : charMaxLevel}
      onLevel={setLevel}
      onAscend={canAscend ? setAscension : undefined}
      ascendLabel={t(
        'characterAscensionToggle',
        'Toggle the ascension at level {{level}}',
        { level }
      )}
      disabled={disabled}
    >
      {presets}
    </LevelFields>
  )
}
