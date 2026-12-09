import { useDataManagerValues } from '@genshin-optimizer/common/database-ui'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { Box } from '@mui/material'
import { useMemo } from 'react'
import { useActiveBuild } from './BuildPill'
import { BuildKindIcon } from './buildKinds'
import { activeOption, memberBuildOptions } from './buildOptions'
import { GearIcons } from './QuickBuildSwitcher'

/** A member's build in use on one quiet line: its kind's icon, its name, its weapon and sets */
export function ActiveBuildLine({
  teamId,
  teamCharId,
}: {
  teamId: string
  teamCharId: string
}) {
  const database = useDatabase()
  const { kind, name, datum } = useActiveBuild(teamId, teamCharId)
  const arts = useDataManagerValues(database.arts)
  const option = useMemo(() => {
    const options =
      datum && arts && memberBuildOptions(database, teamId, teamCharId)
    return options ? activeOption(options) : undefined
  }, [database, teamId, teamCharId, datum, arts])
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.5,
        minWidth: 0,
        maxWidth: '100%',
      }}
    >
      <BuildKindIcon kind={kind} sx={{ fontSize: 14, flexShrink: 0 }} />
      <Box
        component="span"
        sx={{
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {name}
      </Box>
      {option && <GearIcons option={option} />}
    </Box>
  )
}
