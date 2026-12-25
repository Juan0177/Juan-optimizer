import { SqBadge } from '@genshin-optimizer/common/ui'
import { evalIfFunc } from '@genshin-optimizer/common/util'
import type { BuffRef } from '@genshin-optimizer/engine/team'
import { TeamCharacterContext } from '@genshin-optimizer/gi/db-ui'
import type { DocumentConditional } from '@genshin-optimizer/gi/sheets'
import type { Palette } from '@mui/material'
import { Box } from '@mui/material'
import type { ReactNode } from 'react'
import { useContext, useMemo } from 'react'
import { DataContext } from '../../context'
import { useOpenMemberPage } from '../../hooks/memberPage'
import type { BuffOption } from './BuffStateText'
import { BuffStateText } from './BuffStateText'

/** A sheet's conditional: its condition, and the state it is in on the right (a row each for several) */
export function ConditionalState({
  conditional,
}: {
  conditional: DocumentConditional
}) {
  const { data } = useContext(DataContext)
  if ('path' in conditional) {
    const options = Object.entries(evalIfFunc(conditional.states, data)).map(
      ([value, { name }]) => ({ value, name })
    )
    return (
      <StateRow
        name={conditional.name}
        path={conditional.path}
        options={options}
      />
    )
  }
  return (
    <Box
      className="sheet-states"
      sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}
    >
      {Object.entries(evalIfFunc(conditional.states, data)).map(
        ([value, { name, path }]) => (
          <StateRow
            key={value}
            name={name}
            path={path}
            options={[{ value, name: undefined }]}
          />
        )
      )}
    </Box>
  )
}

function StateRow({
  name,
  path,
  options,
}: {
  name: ReactNode
  path: readonly string[]
  options: BuffOption[]
}) {
  const { teamId, teamChar } = useContext(TeamCharacterContext)
  const { data } = useContext(DataContext)
  const characterKey = teamChar.key
  const ref = useMemo(
    (): BuffRef => ({
      owner: TEAM_SWITCHES.has(path[0]) ? 'team' : characterKey,
      path: [...path],
    }),
    [characterKey, path]
  )
  const page = useOpenMemberPage({ teamId, characterKey, data })
  const state = useMemo(() => page?.stateOf(ref), [page, ref])
  if (!state) return null
  return (
    <Box
      className="sheet-state"
      sx={{
        display: 'flex',
        // (On or Off stays beside its condition; a named state can take a line of its own)
        flexWrap: options.length > 1 ? 'wrap' : 'nowrap',
        alignItems: 'baseline',
        justifyContent: 'space-between',
        columnGap: 1.5,
        px: 1.25,
        py: 0.25,
      }}
    >
      <Box
        component="span"
        sx={{
          minWidth: 0,
          fontSize: 13.5,
          fontWeight: 550,
          lineHeight: 1.4,
          color: state.value ? 'text.primary' : 'text.secondary',
        }}
      >
        {name}
        {options.length === 1 && <StateBadge name={options[0].name} />}
      </Box>
      <BuffStateText options={options} state={state} />
    </Box>
  )
}

/** The switches a team has, not one of its members */
const TEAM_SWITCHES = new Set(['resonance', 'reaction'])

/** The one state's name, in its element's colour */
function StateBadge({ name }: { name: ReactNode }) {
  if (!name) return null
  const { color, children } =
    typeof name === 'object' && 'props' in name
      ? (name.props as { color?: keyof Palette; children?: ReactNode })
      : {}
  return (
    <SqBadge sx={{ ml: 0.75, whiteSpace: 'unset' }} color={color ?? 'primary'}>
      {color ? <span>{children}</span> : name}
    </SqBadge>
  )
}
