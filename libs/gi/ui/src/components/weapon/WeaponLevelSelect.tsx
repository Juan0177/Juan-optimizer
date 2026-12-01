import { DropdownButton, NumberInputLazy } from '@genshin-optimizer/common/ui'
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
import {
  Box,
  Button,
  InputAdornment,
  MenuItem,
  Typography,
} from '@mui/material'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { levelShort } from '../../util/statName'

export function WeaponLevelSelect({
  level,
  ascension,
  setBoth,
  useLow = false,
  disabled = false,
  warning = false,
  compact = false,
}: {
  level: number
  ascension: AscensionKey
  setBoth: (action: { level?: number; ascension?: AscensionKey }) => void
  useLow?: boolean
  disabled?: boolean
  warning?: boolean
  compact?: boolean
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
  if (compact)
    return (
      <Box sx={{ display: 'flex', alignItems: 'stretch', gap: 0.5 }}>
        <NumberInputLazy
          size="small"
          fullWidth
          value={level}
          onChange={(value) => {
            if (value !== level) setLevel(value || 1)
          }}
          disabled={disabled}
          label={t('weaponLevel', 'Weapon level')}
          inputProps={{ min: 1, max: useLow ? maxLevelLow : maxLevel }}
          InputProps={{
            sx: {
              pr: 0.75,
              '& input': {
                minWidth: 25,
                px: 1,
                fontVariantNumeric: 'tabular-nums',
              },
            },
            endAdornment: (
              <InputAdornment position="end" sx={{ ml: 0 }}>
                {canAscend && !disabled ? (
                  <Button
                    size="small"
                    color="inherit"
                    onClick={setAscension}
                    aria-label={t(
                      'weaponAscensionToggle',
                      'Toggle weapon ascension at level {{level}}',
                      { level }
                    )}
                    sx={{ minWidth: 0, px: 0.5, whiteSpace: 'nowrap' }}
                  >
                    / {ascensionMaxLevels[ascension]}
                  </Button>
                ) : (
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ whiteSpace: 'nowrap' }}
                  >
                    / {ascensionMaxLevels[ascension]}
                  </Typography>
                )}
              </InputAdornment>
            ),
          }}
        />
        <DropdownButton
          id="direct-stats-weapon-presets"
          size="small"
          title={null}
          aria-label={t('selectlevel')}
          disabled={disabled}
          variant="outlined"
          color="inherit"
          sx={{
            minWidth: 32,
            px: 0.5,
            borderColor: 'divider',
            '& .MuiButton-endIcon': { m: 0, color: 'text.secondary' },
          }}
        >
          {presets}
        </DropdownButton>
      </Box>
    )

  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', rowGap: '4px' }}>
      <NumberInputLazy
        variant="filled"
        value={level}
        disabled={disabled}
        onChange={(e) => {
          setLevel(e || 1)
        }}
        type="number"
        InputProps={{
          inputProps: {
            min: 0,
            max: 100,
            sx: { width: '4em' },
          },
          endAdornment: (
            <InputAdornment position="end" sx={{ width: '100%' }}>
              <Button
                sx={{ ml: 'auto' }}
                disabled={!canAscend || disabled}
                onClick={setAscension}
                color={warning ? 'warning' : undefined}
              >
                <strong>/ {ascensionMaxLevel[ascension]}</strong>
              </Button>
            </InputAdornment>
          ),
        }}
        color={warning ? 'warning' : undefined}
        focused={warning ? true : undefined}
        sx={{ height: '100%', mr: '4px', flexGrow: 1 }}
        label={t('sortMap.level')} // juanlab: tradotto (era "Level" fisso)
      />
      <DropdownButton
        title={t('selectlevel')}
        sx={{ borderRadius: '4px', width: '100px', flexGrow: 1 }}
        disabled={disabled}
        color={warning ? 'warning' : undefined}
      >
        {presets}
      </DropdownButton>
    </Box>
  )
}
