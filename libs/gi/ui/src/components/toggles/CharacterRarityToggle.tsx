import type { SolidToggleButtonGroupProps } from '@genshin-optimizer/common/ui'
import {
  filterToggleValue,
  SolidToggleButtonGroup,
  ToggleButtonCount,
} from '@genshin-optimizer/common/ui'
import { handleMultiSelect } from '@genshin-optimizer/common/util'
import type { CharacterRarityKey } from '@genshin-optimizer/gi/consts'
import { allCharacterRarityKeys } from '@genshin-optimizer/gi/consts'
import { ToggleButton } from '@mui/material'
import type { ReactNode } from 'react'
import { QuietStars } from './WeaponRarityToggle'

type CharacterRarityToggleProps = Omit<
  SolidToggleButtonGroupProps,
  'onChange' | 'value' | 'quiet'
> & {
  onChange: (value: CharacterRarityKey[]) => void
  value: CharacterRarityKey[]
  /** How many there are of each; without it the stars alone (a list's toolbar) */
  totals?: Record<CharacterRarityKey, ReactNode>
}
const rarityHandler = handleMultiSelect([...allCharacterRarityKeys])
export function CharacterRarityToggle({
  value,
  totals,
  onChange,
  ...props
}: CharacterRarityToggleProps) {
  return (
    <SolidToggleButtonGroup
      quiet
      size="small"
      value={filterToggleValue(value, allCharacterRarityKeys)}
      {...props}
    >
      {allCharacterRarityKeys.map((star) => (
        <ToggleButton
          key={star}
          value={star}
          onClick={() => onChange(rarityHandler(value, star))}
        >
          <QuietStars stars={star} />
          {totals && <ToggleButtonCount>{totals[star]}</ToggleButtonCount>}
        </ToggleButton>
      ))}
    </SolidToggleButtonGroup>
  )
}
