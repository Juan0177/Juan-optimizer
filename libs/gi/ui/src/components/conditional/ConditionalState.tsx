import { evalIfFunc } from '@genshin-optimizer/common/util'
import type { BuffRef } from '@genshin-optimizer/engine/team'
import { TeamCharacterContext } from '@genshin-optimizer/gi/db-ui'
import type { DocumentConditional } from '@genshin-optimizer/gi/sheets'
import { Box } from '@mui/material'
import type { ReactNode } from 'react'
import { useContext, useMemo } from 'react'
import { DataContext, SheetSwitchesContext } from '../../context'
import { useOpenMemberPage } from '../../hooks/memberPage'
import type { BuffOption } from './BuffStateText'
import { BuffStateText } from './BuffStateText'
import { ConditionalSwitch, StateBadge } from './ConditionalSwitch'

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
  const { key: characterKey } = useContext(TeamCharacterContext).teamChar
  const switches = useContext(SheetSwitchesContext)
  const ref = useMemo(
    (): BuffRef => ({
      owner: TEAM_SWITCHES.has(path[0]) ? 'team' : characterKey,
      path: [...path],
    }),
    [characterKey, path]
  )
  return switches ? (
    <ConditionalSwitch
      name={name}
      options={options}
      state={switches.stateOf(ref)}
      onChange={(value) => switches.set(ref, value)}
    />
  ) : (
    <StateText name={name} buff={ref} options={options} />
  )
}

function StateText({
  name,
  buff: ref,
  options,
}: {
  name: ReactNode
  buff: BuffRef
  options: BuffOption[]
}) {
  const { teamId, teamChar } = useContext(TeamCharacterContext)
  const { data } = useContext(DataContext)
  const page = useOpenMemberPage({
    teamId,
    characterKey: teamChar.key,
    data,
  })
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
