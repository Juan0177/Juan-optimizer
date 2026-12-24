import { iconInlineProps } from '@genshin-optimizer/common/svgicons'
import { SolidToggleButtonGroup } from '@genshin-optimizer/common/ui'
import { handleMultiSelect } from '@genshin-optimizer/common/util'
import type { SubstatKey } from '@genshin-optimizer/gi/consts'
import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import { Box, ToggleButton } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { rowStatName } from '../gear/GearParts'
import { ArtifactStatWithUnit } from './ArtifactStatKeyDisplay'

const select = handleMultiSelect([...allSubstatKeys])
// HP/ATK/DEF (flat and %) on the first row, the rest below
const keyRows = [allSubstatKeys.slice(0, 6), allSubstatKeys.slice(6)]
/** Those too long for a cell: EM, ER as on the cards */
const SHORT = new Set<SubstatKey>(['eleMas', 'enerRech_'])

/** Which substats count: two aligned rows (6 + 4) when there is room, otherwise rows of 3 and 2 */
export function SubstatToggle({
  selectedKeys,
  onChange,
}: {
  selectedKeys: SubstatKey[]
  onChange: (keys: SubstatKey[]) => void
}) {
  const { t } = useTranslation('page_team')
  return (
    <Box sx={{ containerType: 'inline-size' }}>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
        {keyRows.map((keys) => (
          <SolidToggleButtonGroup
            key={keys[0]}
            quiet
            size="small"
            value={selectedKeys.filter((k) => keys.includes(k))}
            sx={{
              display: 'grid',
              gridTemplateColumns: `repeat(${keys.length / 2}, minmax(0, 1fr))`,
              '@container (min-width: 520px)': {
                gridTemplateColumns: `repeat(${keys.length}, minmax(0, 1fr))`,
              },
            }}
          >
            {keys.map((key) => (
              <ToggleButton
                key={key}
                value={key}
                onClick={() => onChange(select(selectedKeys, key))}
              >
                <StatIcon statKey={key} iconProps={iconInlineProps} />
                {SHORT.has(key) ? (
                  <span>{rowStatName(key, t)}</span>
                ) : (
                  <ArtifactStatWithUnit statKey={key} />
                )}
              </ToggleButton>
            ))}
          </SolidToggleButtonGroup>
        ))}
      </Box>
    </Box>
  )
}
