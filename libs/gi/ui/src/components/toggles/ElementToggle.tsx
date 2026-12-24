import type { SolidToggleButtonGroupProps } from '@genshin-optimizer/common/ui'
import {
  filterToggleValue,
  SolidColoredToggleButton,
  SolidToggleButtonGroup,
  ToggleButtonCount,
} from '@genshin-optimizer/common/ui'
import { handleMultiSelect } from '@genshin-optimizer/common/util'
import type { ElementKey } from '@genshin-optimizer/gi/consts'
import { allElementKeys } from '@genshin-optimizer/gi/consts'
import { ElementIcon } from '@genshin-optimizer/gi/svgicons'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

type ElementToggleProps = Omit<
  SolidToggleButtonGroupProps,
  'onChange' | 'value' | 'quiet'
> & {
  onChange: (value: ElementKey[]) => void
  value: ElementKey[]
  /** How many there are of each; without it the icons alone (a list's toolbar) */
  totals?: Record<ElementKey, ReactNode>
}
const elementHandler = handleMultiSelect([...allElementKeys])

/** Which elements a list shows, each in its own colour */
export function ElementToggle({
  value,
  totals,
  onChange,
  ...props
}: ElementToggleProps) {
  const { t } = useTranslation('sheet_gen')
  return (
    <SolidToggleButtonGroup
      quiet
      size="small"
      value={filterToggleValue(value, allElementKeys)}
      {...props}
    >
      {allElementKeys.map((ele) => (
        <SolidColoredToggleButton
          quiet
          key={ele}
          value={ele}
          selectedColor={ele}
          onClick={() => onChange(elementHandler(value, ele))}
          sx={(theme) => ({
            '& svg': { color: theme.palette[ele].main },
            '&:not(:hover, .Mui-selected) svg': { opacity: 0.75 },
          })}
        >
          <ElementIcon
            ele={ele}
            iconProps={{ fontSize: 'small', titleAccess: t(`element.${ele}`) }}
          />
          {totals && <ToggleButtonCount>{totals[ele]}</ToggleButtonCount>}
        </SolidColoredToggleButton>
      ))}
    </SolidToggleButtonGroup>
  )
}
