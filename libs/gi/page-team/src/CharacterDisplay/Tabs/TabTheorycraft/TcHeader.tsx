import { TeamCharacterContext, useDatabase } from '@genshin-optimizer/gi/db-ui'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import { Box, Button, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { BuildKindIcon, buildTcKindOf } from '../../../BuildSwitcher'
import { BuildTcContext } from '../../../BuildTcContext'
import { Panel, type } from '../../../TeamOptimize/ui'
import { buildBeforeTc, previousBuildDatum } from './buildBeforeTc'

/** Which what-if build is open, its tools, and the way back to the real one */
export function TcHeader({
  note,
  tools,
  disabled,
}: {
  note: string
  tools: ReactNode
  disabled?: boolean
}) {
  const { t } = useTranslation(['page_character', 'page_team'])
  const database = useDatabase()
  const { teamId, teamCharId, loadoutDatum } = useContext(TeamCharacterContext)
  const { buildTc } = useContext(BuildTcContext)
  const back = buildBeforeTc(database, loadoutDatum)
  return (
    <Panel
      sx={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        columnGap: 1.25,
        rowGap: 1,
        py: 1.25,
      }}
    >
      <BuildKindIcon kind={buildTcKindOf(buildTc)} />
      <Box sx={{ flex: '1 1 240px', minWidth: 0 }}>
        <Typography noWrap sx={type.title}>
          {buildTc.name ||
            (buildTc.directStats
              ? t('page_team:buildSwitch.kind.directStats', 'Direct stats')
              : t('tabs.theorycraft'))}
        </Typography>
        <Typography sx={type.label}>{note}</Typography>
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        {tools}
        <Button
          variant="outlined"
          color="inherit"
          startIcon={<ArrowBackIcon />}
          disabled={disabled}
          onClick={() =>
            database.teams.setLoadoutDatum(
              teamId,
              teamCharId,
              previousBuildDatum(back)
            )
          }
        >
          {t('tabTheorycraft.back', {
            defaultValue: 'Back to {{name}}',
            name: database.teams.getActiveBuildName(
              { ...loadoutDatum, ...back },
              t('tabTheorycraft.equipped', 'Equipped')
            ),
          })}
        </Button>
      </Box>
    </Panel>
  )
}
