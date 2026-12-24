import type { SolidToggleButtonGroupProps } from '@genshin-optimizer/common/ui'
import {
  filterToggleValue,
  ImgIcon,
  SolidToggleButtonGroup,
  ToggleButtonCount,
} from '@genshin-optimizer/common/ui'
import { handleMultiSelect } from '@genshin-optimizer/common/util'
import { imgAssets } from '@genshin-optimizer/gi/assets'
import type { WeaponTypeKey } from '@genshin-optimizer/gi/consts'
import { allWeaponTypeKeys } from '@genshin-optimizer/gi/consts'
import { ToggleButton } from '@mui/material'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

type WeaponToggleProps = Omit<
  SolidToggleButtonGroupProps,
  'onChange' | 'value' | 'quiet'
> & {
  onChange: (value: WeaponTypeKey[]) => void
  value: WeaponTypeKey[]
  /** How many there are of each; without it the icons alone (a list's toolbar) */
  totals?: Record<WeaponTypeKey, ReactNode>
}

const weaponTypeHandler = handleMultiSelect([...allWeaponTypeKeys])
export function WeaponToggle({
  value,
  totals,
  onChange,
  ...props
}: WeaponToggleProps) {
  const { t } = useTranslation('page_weapon')
  return (
    <SolidToggleButtonGroup
      quiet
      size="small"
      value={filterToggleValue(value, allWeaponTypeKeys)}
      {...props}
    >
      {allWeaponTypeKeys.map((wt) => (
        <ToggleButton
          key={wt}
          value={wt}
          onClick={() => onChange(weaponTypeHandler(value, wt))}
        >
          <ImgIcon
            src={imgAssets.weaponTypes?.[wt]}
            size={1.5}
            alt={t(`weaponType.${wt}`)}
            title={t(`weaponType.${wt}`)}
          />
          {totals && <ToggleButtonCount>{totals[wt]}</ToggleButtonCount>}
        </ToggleButton>
      ))}
    </SolidToggleButtonGroup>
  )
}
