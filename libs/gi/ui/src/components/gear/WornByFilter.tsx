import {
  SolidToggleButtonGroup,
  ToggleButtonCount,
} from '@genshin-optimizer/common/ui'
import type { LocationCharacterKey } from '@genshin-optimizer/gi/consts'
import BusinessCenterIcon from '@mui/icons-material/BusinessCenter'
import PersonSearchIcon from '@mui/icons-material/PersonSearch'
import type { SxProps, Theme } from '@mui/material'
import { Box, ToggleButton } from '@mui/material'
import { Suspense } from 'react'
import { LocationFilterMultiAutocomplete } from '../character/LocationFilterMultiAutocomplete'
import {
  savedWornBy,
  type WornBy,
  type WornByChoice,
  wornByChoice,
} from './wornBy'

const buttons = ['unequipped', 'equipped'] as const

/** Unequipped, equipped, or some characters' gear only: nothing chosen shows everything */
export function WornByFilter({
  value,
  onChange,
  names,
  totals,
  characterTotals,
  buttonsSx,
  charactersSx,
}: {
  value: WornBy
  onChange: (value: WornBy) => void
  names: Record<(typeof buttons)[number], string>
  totals: Record<(typeof buttons)[number], string>
  characterTotals: Record<LocationCharacterKey, string>
  buttonsSx?: SxProps<Theme>
  charactersSx?: SxProps<Theme>
}) {
  const choice = wornByChoice(value)
  const choose = (change: Partial<WornByChoice>) =>
    onChange(savedWornBy({ ...choice, ...change }))
  return (
    <>
      <SolidToggleButtonGroup
        quiet
        fullWidth
        size="small"
        sx={buttonsSx}
        value={buttons.filter((button) => choice[button])}
      >
        <ToggleButton
          value="unequipped"
          onClick={() => choose({ unequipped: !choice.unequipped })}
        >
          <BusinessCenterIcon fontSize="small" />
          <span>{names.unequipped}</span>
          <ToggleButtonCount>{totals.unequipped}</ToggleButtonCount>
        </ToggleButton>
        <ToggleButton
          value="equipped"
          onClick={() => choose({ equipped: !choice.equipped, characters: [] })}
        >
          <PersonSearchIcon fontSize="small" />
          <span>{names.equipped}</span>
          <ToggleButtonCount>{totals.equipped}</ToggleButtonCount>
        </ToggleButton>
      </SolidToggleButtonGroup>
      <Suspense fallback={null}>
        <Box sx={charactersSx}>
          <LocationFilterMultiAutocomplete
            size="small"
            totals={characterTotals}
            locations={choice.characters}
            setLocations={(characters) =>
              choose({ equipped: false, characters })
            }
          />
        </Box>
      </Suspense>
    </>
  )
}
