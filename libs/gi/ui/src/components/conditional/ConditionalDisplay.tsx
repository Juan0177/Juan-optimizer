import type { CardBackgroundColor } from '@genshin-optimizer/common/ui'
import { CardThemed } from '@genshin-optimizer/common/ui'
import { evalIfFunc } from '@genshin-optimizer/common/util'
import { TeamCharacterContext } from '@genshin-optimizer/gi/db-ui'
import type {
  DocumentConditional,
  DocumentSection,
} from '@genshin-optimizer/gi/sheets'
import type { SxProps } from '@mui/material'
import { Box } from '@mui/material'
import { useContext } from 'react'
import { DataContext } from '../../context'
import { HeaderDisplay } from '../sheet/DocumentDisplay'
import { FieldsDisplay } from '../sheet/FieldDisplay'
import { ConditionalState } from './ConditionalState'

type ConditionalDisplayProps = {
  conditional: DocumentConditional
  hideHeader?: boolean | ((section: DocumentSection) => boolean)
  hideDesc?: boolean
  bgt?: CardBackgroundColor
  sx?: SxProps
  /** no card or padding of its own, for a parent card that already frames it */
  flat?: boolean
  /** a smaller header (narrow columns) */
  compact?: boolean
}

/** What a state gives (a count the rotation averages can be between two of the sheet's: the lower's) */
function fieldsAt<T>(states: Record<string, { fields: T[] }>, value: string) {
  if (states[value] || Number.isNaN(+value)) return states[value]?.fields
  const counts = Object.keys(states).map(Number)
  const lower = counts.filter((count) => count <= +value)
  return states[lower.length ? Math.max(...lower) : Math.min(...counts)]?.fields
}

export function ConditionalDisplay({
  conditional,
  hideHeader = false,
  hideDesc = false,
  bgt = 'normal',
  sx,
  flat = false,
  compact = false,
}: ConditionalDisplayProps) {
  const { data } = useContext(DataContext)
  const { teamId } = useContext(TeamCharacterContext)
  if (!data) return null
  if (!teamId) return null
  let fields
  if ('path' in conditional) {
    const condVal = data.get(conditional.value).value
    fields = condVal && fieldsAt(evalIfFunc(conditional.states, data), condVal)
  } /* if ("path" in Object.entries(conditional.states)[0]) */ else {
    const condStates = evalIfFunc(conditional.states, data)
    fields = Object.values(condStates).flatMap((state) => {
      const stateVal = data.get(state.value).value
      return stateVal ? state.fields : []
    })
  }
  const content = (
    <>
      {!evalIfFunc(hideHeader, conditional) && (
        <HeaderDisplay
          header={conditional.header}
          hideDesc={hideDesc}
          compact={compact}
        />
      )}
      {/* the condition's state and what it then gives, as one padded group */}
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: 1,
          p: flat ? 0 : 1.25,
          minWidth: 0,
          '& > *': { minWidth: 0 },
        }}
      >
        <ConditionalState conditional={conditional} />
        {fields && <FieldsDisplay bgt={bgt} fields={fields} />}
      </Box>
    </>
  )
  return flat ? (
    <Box className="sheet-group" sx={sx}>
      {content}
    </Box>
  ) : (
    <CardThemed bgt={bgt} sx={sx}>
      {content}
    </CardThemed>
  )
}
