import { DropdownButton, NumberInputLazy } from '@genshin-optimizer/common/ui'
import type { Unit } from '@genshin-optimizer/common/util'
import { clamp, getUnitStr } from '@genshin-optimizer/common/util'
import {
  allSubstatKeys,
  artSubstatRollData,
} from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import type { ISubstat } from '@genshin-optimizer/gi/good'
import { allStats } from '@genshin-optimizer/gi/stats'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import { giTokens } from '@genshin-optimizer/gi/theme'
import {
  artDisplayValue,
  getSubstatSummedRolls,
  getSubstatValuesPercent,
  sortedSubstatRolls,
} from '@genshin-optimizer/gi/util'
import {
  alpha,
  Box,
  ButtonBase,
  Checkbox,
  FormControlLabel,
  ListItemIcon,
  ListItemText,
  MenuItem,
  Slider,
} from '@mui/material'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArtifactStatWithUnit } from '../ArtifactStatKeyDisplay'
import type { RollColorKey } from '../util'

function getCorrectSubstats(
  artifact: ICachedArtifact | undefined,
  isUnactivatedSubstat: boolean,
  substatIndex: number
) {
  if (
    artifact?.unactivatedSubstats &&
    substatIndex === 3 &&
    isUnactivatedSubstat
  ) {
    return artifact.unactivatedSubstats[0]
  } else {
    return artifact?.substats[substatIndex]
  }
}

export function SubstatInput({
  index,
  artifact,
  setSubstat,
  setInitialSubstatValue,
  onChange,
  isUnactivatedSubstat,
}: {
  index: number
  artifact: ICachedArtifact | undefined
  setSubstat: (
    index: number,
    substat: ISubstat,
    isUnactivatedSubstat: boolean
  ) => void
  setInitialSubstatValue: (index: number, value: number | undefined) => void
  onChange: (index: number, substat: ISubstat, isChecked: boolean) => void
  isUnactivatedSubstat: boolean
}) {
  const { t } = useTranslation('artifact')
  const { mainStatKey = '', rarity = 5, level = 0 } = artifact ?? {}
  const {
    key = '',
    value = 0,
    rolls = [],
    efficiency = 0,
    initialValue,
  } = getCorrectSubstats(artifact, isUnactivatedSubstat, index) ?? {}

  const accurateValue = rolls.reduce((a, b) => a + b, 0)
  const unit = getUnitStr(key),
    rollNum = rolls.length

  let error = '',
    allowedRolls = 0

  if (artifact) {
    // Account for the rolls it will need to fill all 4 substates, +1 for its base roll
    const rarity = artifact.rarity
    const { numUpgrades, high } = artSubstatRollData[rarity]
    const maxRollNum = numUpgrades + high - 3
    allowedRolls = maxRollNum - rollNum
  }
  const rollData = artifact && key ? getSubstatValuesPercent(key, rarity) : []
  const rollOffset = 7 - rollData.length

  if (!rollNum && key && value)
    error = error || t('editor.substat.error.noCalc')
  if (allowedRolls < 0)
    error =
      error ||
      t('editor.substat.error.noOverRoll', { value: allowedRolls + rollNum })

  const marks = useMemo(
    () =>
      key
        ? [
            { value: 0 },
            ...getSubstatSummedRolls(rarity, key).map((v) => ({ value: v })),
          ]
        : [{ value: 0 }],
    [key, rarity]
  )

  const showInitialValue = level === 20 && !!key

  // With exactly one total roll, the substat's value is unambiguously its
  // initial roll, so keep it recorded automatically (and don't offer the
  // slider). This also corrects a stale value carried over from when the
  // substat had multiple rolls.
  useEffect(() => {
    if (showInitialValue && rollNum === 1 && initialValue !== value)
      setInitialSubstatValue(index, value)
  }, [
    showInitialValue,
    rollNum,
    initialValue,
    value,
    index,
    setInitialSubstatValue,
  ])

  const initialRollValues = useMemo(() => {
    if (!(showInitialValue && rollNum > 1) || !rollData.length) return []
    const minRoll = Math.min(...rollData),
      maxRoll = Math.max(...rollData)
    return rollData
      .filter((v) => {
        const remaining = accurateValue - v
        return (
          remaining >= (rollNum - 1) * minRoll - 1e-6 &&
          remaining <= (rollNum - 1) * maxRoll + 1e-6
        )
      })
      .map((v) => Number.parseFloat(artDisplayValue(v, unit)))
  }, [showInitialValue, rollNum, rollData, accurateValue, unit])

  // If a change to the roll value makes the currently selected initial roll no
  // longer a possible first roll, reset it.
  useEffect(() => {
    if (
      showInitialValue &&
      rollNum > 1 &&
      initialValue !== undefined &&
      !initialRollValues.some(
        (v) => artDisplayValue(v, unit) === artDisplayValue(initialValue, unit)
      )
    )
      setInitialSubstatValue(index, undefined)
  }, [
    showInitialValue,
    rollNum,
    initialValue,
    initialRollValues,
    unit,
    index,
    setInitialSubstatValue,
  ])

  const rollCount = rollNum ? `roll${clamp(rollNum, 1, 6)}.main` : undefined
  const rolled = sortedSubstatRolls(rolls, initialValue !== undefined)
  const unactivatable =
    index === 3 && !!artifact && (level === 0 || isUnactivatedSubstat)
  return (
    <Box
      sx={{
        px: 1.25,
        pt: 1,
        pb: 0.75,
        borderRadius: 1,
        bgcolor: giTokens.panelDark,
        boxShadow: `inset 0 0 0 1px ${giTokens.hairline}`,
      }}
    >
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
        <DropdownButton
          variant="outlined"
          color="inherit"
          startIcon={key ? <StatIcon statKey={key} /> : undefined}
          title={
            <Box
              component="span"
              sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}
            >
              {key ? (
                <ArtifactStatWithUnit statKey={key} />
              ) : (
                t('editor.substat.substatFormat', { value: index + 1 })
              )}
            </Box>
          }
          disabled={!artifact}
          sx={{
            flex: '1 1 150px',
            minWidth: 0,
            height: 36,
            justifyContent: 'flex-start',
            whiteSpace: 'nowrap',
            color: key ? 'text.primary' : 'text.secondary',
            '& .MuiButton-endIcon': { ml: 'auto', color: 'text.secondary' },
          }}
        >
          {key && (
            <MenuItem
              onClick={() =>
                setSubstat(index, { key: '', value: 0 }, isUnactivatedSubstat)
              }
            >
              {t('editor.substat.noSubstat')}
            </MenuItem>
          )}
          {allSubstatKeys
            .filter((key) => mainStatKey !== key)
            .map((k) => (
              <MenuItem
                key={k}
                selected={key === k}
                disabled={key === k}
                onClick={() =>
                  setSubstat(index, { key: k, value: 0 }, isUnactivatedSubstat)
                }
              >
                <ListItemIcon>
                  <StatIcon statKey={k} />
                </ListItemIcon>
                <ListItemText>
                  <ArtifactStatWithUnit statKey={k} />
                </ListItemText>
              </MenuItem>
            ))}
        </DropdownButton>
        <NumberInputLazy
          size="small"
          float={unit === '%'}
          placeholder={t('editor.substat.selectSub')}
          value={key ? value : 0}
          onChange={(value) =>
            setSubstat(index, { key, value: value ?? 0 }, isUnactivatedSubstat)
          }
          disabled={!key || (isUnactivatedSubstat && index === 3)}
          error={!!error}
          inputProps={{
            'aria-label': t('editor.substat.selectSub'),
            sx: { textAlign: 'right', fontVariantNumeric: 'tabular-nums' },
          }}
          sx={{ width: 84, '& .MuiInputBase-root': { height: 36 } }}
        />
        {/* what it would be after one more roll: a click enters it */}
        {!!rollData.length && (
          <Box
            role="group"
            aria-label={t('editor.substat.nextRolls')}
            title={t('editor.substat.nextRolls')}
            sx={{
              display: 'flex',
              gap: 0.5,
              flex: { xs: '1 0 100%', sm: 'none' },
            }}
          >
            {rollData.map((v, i) => {
              let newValue = artDisplayValue(accurateValue + v, unit)
              newValue =
                allStats.art.subRollCorrection[rarity]?.[key]?.[newValue] ??
                newValue
              const roll = `roll${clamp(rollOffset + i, 1, 6)}` as RollColorKey
              return (
                <ButtonBase
                  key={v}
                  disabled={
                    (!!value && !rollNum) ||
                    allowedRolls <= 0 ||
                    (isUnactivatedSubstat && rollNum > 0 && index === 3)
                  }
                  onClick={() =>
                    setSubstat(
                      index,
                      { key, value: Number.parseFloat(newValue) },
                      isUnactivatedSubstat
                    )
                  }
                  sx={({ palette }) => ({
                    flex: { xs: 1, sm: 'none' },
                    minWidth: 44,
                    height: 36,
                    px: 0.75,
                    borderRadius: '8px',
                    fontSize: 13,
                    fontWeight: 650,
                    fontVariantNumeric: 'tabular-nums',
                    color: palette[roll].main,
                    bgcolor: alpha(palette[roll].main, 0.1),
                    transition: 'background-color .12s',
                    '&:hover': { bgcolor: alpha(palette[roll].main, 0.2) },
                    '&.Mui-focusVisible': {
                      outline: `2px solid ${giTokens.gold}`,
                      outlineOffset: 1,
                    },
                    '&.Mui-disabled': { opacity: 0.35 },
                  })}
                >
                  {newValue}
                </ButtonBase>
              )
            })}
          </Box>
        )}
      </Box>
      <Box sx={{ px: 1, height: 30 }}>
        <SliderWrapper
          value={value}
          marks={marks}
          setValue={(v) =>
            setSubstat(
              index,
              { key, value: (v as number) ?? 0 },
              isUnactivatedSubstat
            )
          }
          disabled={!key || (isUnactivatedSubstat && index === 3)}
          initialRollValues={initialRollValues}
          initialValue={initialValue}
          unit={unit}
          setInitialValue={(v) => setInitialSubstatValue(index, v)}
        />
      </Box>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          minHeight: 24,
          fontSize: 13,
          fontVariantNumeric: 'tabular-nums',
          color: 'text.secondary',
        }}
      >
        {error ? (
          <Box component="span" sx={{ color: 'error.main' }}>
            {error}
          </Box>
        ) : (
          key && (
            <>
              <Box component="span" sx={{ color: rollCount, fontWeight: 600 }}>
                {rollNum
                  ? t('editor.substat.RollCount', { count: rollNum })
                  : t('editor.substat.noRoll')}
              </Box>
              {rolled.map((val, i) => (
                <Box
                  component="span"
                  key={`${i}.${val}`}
                  sx={{
                    color: `roll${clamp(rollOffset + rollData.indexOf(val), 1, 6)}.main`,
                  }}
                >
                  {artDisplayValue(val, unit)}
                </Box>
              ))}
            </>
          )
        )}
        {unactivatable && (
          <FormControlLabel
            label={t('editor.unactivated')}
            control={
              <Checkbox
                size="small"
                checked={isUnactivatedSubstat}
                onChange={(e) =>
                  onChange(index, { key, value }, e.target.checked)
                }
                sx={{ p: 0, mr: 0.75 }}
                disabled={level > 0}
              />
            }
            sx={{ m: 0, '& .MuiFormControlLabel-label': { fontSize: 13 } }}
          />
        )}
        {!error && !!efficiency && (
          <Box component="span" sx={{ ml: 'auto' }}>
            {t('card.rollValue', 'RV')}{' '}
            <Box component="b" sx={{ fontWeight: 650, color: rollCount }}>
              {(efficiency * 100).toFixed()}%
            </Box>
          </Box>
        )}
      </Box>
    </Box>
  )
}
function SliderWrapper({
  value,
  setValue,
  marks,
  disabled = false,
  initialRollValues = [],
  initialValue,
  unit,
  setInitialValue,
}: {
  value: number
  setValue: (v: number) => void
  marks: Array<{ value: number }>
  disabled: boolean
  initialRollValues?: number[]
  initialValue?: number
  unit?: Unit
  setInitialValue?: (v: number | undefined) => void
}) {
  const [innerValue, setinnerValue] = useState(value)
  useEffect(() => setinnerValue(value), [value])
  const max = marks[marks.length - 1]?.value ?? 0
  return (
    <Box sx={{ position: 'relative' }}>
      <Slider
        value={innerValue}
        step={null}
        disabled={disabled}
        marks={marks}
        min={0}
        max={max}
        onChange={(_e, v) => setinnerValue(v as number)}
        onChangeCommitted={(_e, v) => setValue(v as number)}
        valueLabelDisplay="auto"
      />
      {!disabled && !!initialRollValues.length && max > 0 && (
        <InitialValueSlider
          initialRollValues={initialRollValues}
          initialValue={initialValue}
          unit={unit}
          max={max}
          setInitialValue={setInitialValue}
        />
      )}
    </Box>
  )
}

// An invisible slider layered on top of the substat slider. Only its thumb is
// shown, so the user can drag it to the first-roll dots to record/save the
// substat's `initialValue`. When no initial value is set the thumb is parked
// (grayed) at the minimum; dragging it back there clears the value again.
function InitialValueSlider({
  initialRollValues,
  initialValue,
  unit,
  max,
  setInitialValue,
}: {
  initialRollValues: number[]
  initialValue?: number
  unit?: Unit
  max: number
  setInitialValue?: (v: number | undefined) => void
}) {
  const { t } = useTranslation('artifact')
  const marks = useMemo(
    () => [{ value: 0 }, ...initialRollValues.map((v) => ({ value: v }))],
    [initialRollValues]
  )
  const defined = initialValue !== undefined
  const [innerValue, setInnerValue] = useState(initialValue ?? 0)
  useEffect(() => setInnerValue(initialValue ?? 0), [initialValue])
  return (
    <Slider
      value={innerValue}
      step={null}
      marks={marks}
      min={0}
      max={max}
      aria-label={t('editor.substat.initialRoll')}
      valueLabelDisplay="auto"
      valueLabelFormat={(v) => (v ? artDisplayValue(v, unit ?? '') : '—')}
      onChange={(_e, v) => setInnerValue(v as number)}
      onChangeCommitted={(_e, v) =>
        setInitialValue?.((v as number) === 0 ? undefined : (v as number))
      }
      sx={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        // Let clicks fall through to the substat slider underneath; only the
        // thumb itself stays interactive.
        pointerEvents: 'none',
        '& .MuiSlider-rail, & .MuiSlider-track, & .MuiSlider-mark': {
          display: 'none',
        },
        // Small diamond thumb. The diamond is drawn on a rotated ::before so it
        // can carry a real outline (a border on a clip-path'd thumb would be
        // clipped away), while the thumb keeps its centering transform.
        '& .MuiSlider-thumb': {
          pointerEvents: 'auto',
          width: 12,
          height: 12,
          backgroundColor: 'transparent',
          boxShadow: 'none',
          '&:hover, &.Mui-focusVisible, &.Mui-active': { boxShadow: 'none' },
          '&::before': {
            content: '""',
            position: 'absolute',
            top: '50%',
            left: '50%',
            width: 9,
            height: 9,
            // Reset the thumb's inherited 50% radius, otherwise the rotated
            // square renders as a circle.
            borderRadius: 0,
            transform: 'translate(-50%, -50%) rotate(45deg)',
            boxShadow: 'none',
            border: '1px solid',
            borderColor: (theme) => theme.palette.common.black,
            backgroundColor: (theme) =>
              defined ? theme.palette.primary.main : theme.palette.grey[500],
          },
        },
      }}
    />
  )
}
