import type { SolidToggleButtonGroupProps } from '@genshin-optimizer/common/ui'
import {
  filterToggleValue,
  SolidToggleButtonGroup,
  ToggleButtonCount,
} from '@genshin-optimizer/common/ui'
import { handleMultiSelect } from '@genshin-optimizer/common/util'
import type { ArtifactSlotKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import { SlotIcon } from '@genshin-optimizer/gi/svgicons'
import { ToggleButton } from '@mui/material'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

type ArtifactSlotToggleProps = Omit<
  SolidToggleButtonGroupProps,
  'onChange' | 'value' | 'quiet'
> & {
  onChange: (value: ArtifactSlotKey[]) => void
  value: ArtifactSlotKey[]
  /** How many there are of each; without it the icons alone (a list's toolbar) */
  totals?: Record<ArtifactSlotKey, ReactNode>
}

const slotHandler = handleMultiSelect([...allArtifactSlotKeys])

const fiveAcrossSx = {
  display: 'grid',
  gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
  gap: { xs: 0.5, sm: 0.75 },
  '& .MuiToggleButton-root': { px: { xs: '2px', sm: 1 } },
} as const

export function ArtifactSlotToggle({
  value,
  totals,
  onChange,
  ...props
}: ArtifactSlotToggleProps) {
  const { t } = useTranslation('artifact')
  return (
    <SolidToggleButtonGroup
      quiet
      size="small"
      value={filterToggleValue(value, allArtifactSlotKeys)}
      // (all five on one row, on a phone too: each count under its icon)
      sx={totals && props.fullWidth ? fiveAcrossSx : undefined}
      {...props}
    >
      {allArtifactSlotKeys.map((slotKey) => (
        <ToggleButton
          key={slotKey}
          value={slotKey}
          onClick={() => onChange(slotHandler(value, slotKey))}
        >
          <SlotIcon
            slotKey={slotKey}
            iconProps={{
              fontSize: 'small',
              titleAccess: t(`slotName.${slotKey}`),
            }}
          />
          {totals && <ToggleButtonCount>{totals[slotKey]}</ToggleButtonCount>}
        </ToggleButton>
      ))}
    </SolidToggleButtonGroup>
  )
}
