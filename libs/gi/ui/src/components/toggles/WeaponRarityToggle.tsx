import type { SolidToggleButtonGroupProps } from '@genshin-optimizer/common/ui'
import {
  filterToggleValue,
  SolidToggleButtonGroup,
  ToggleButtonCount,
} from '@genshin-optimizer/common/ui'
import { handleMultiSelect } from '@genshin-optimizer/common/util'
import type { RarityKey } from '@genshin-optimizer/gi/consts'
import { allRarityKeys } from '@genshin-optimizer/gi/consts'
import StarRoundedIcon from '@mui/icons-material/StarRounded'
import { Box, ToggleButton } from '@mui/material'
import type { ReactNode } from 'react'

type WeaponRarityToggleProps = Omit<
  SolidToggleButtonGroupProps,
  'onChange' | 'value' | 'quiet'
> & {
  onChange: (value: RarityKey[]) => void
  value: RarityKey[]
  totals?: Record<RarityKey, ReactNode>
}
const rarityHandler = handleMultiSelect([...allRarityKeys])
export function WeaponRarityToggle({
  value,
  totals,
  onChange,
  ...props
}: WeaponRarityToggleProps) {
  return (
    <SolidToggleButtonGroup
      quiet
      size="small"
      value={filterToggleValue(value, allRarityKeys)}
      {...props}
    >
      {allRarityKeys.map((star) => (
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

/** "5★" in a rarity toggle. */
export function QuietStars({ stars }: { stars: number }) {
  return (
    <Box
      component="span"
      sx={{ display: 'inline-flex', alignItems: 'center', fontWeight: 600 }}
    >
      {stars}
      <StarRoundedIcon sx={{ fontSize: '1.1em', ml: '1px' }} />
    </Box>
  )
}
