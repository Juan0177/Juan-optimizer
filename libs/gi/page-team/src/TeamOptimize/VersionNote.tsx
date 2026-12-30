import { useDataManagerValues } from '@genshin-optimizer/common/database-ui'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import ArrowForwardIcon from '@mui/icons-material/ArrowForward'
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined'
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined'
import { alpha, Box, Button, Tooltip, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import {
  searchedFor,
  useVersionSearch,
  useVersionWork,
} from './kqmVersionQueue'
import { setShowInTeams } from './kqmVersions'
import { hairline, tokens, type } from './ui'
import { SearchRing, useSearchPhaseText } from './VersionSearchStatus'

/** On a variant's KQM tab: whose variant it is, and that their settings are shared */
export function VersionNote({
  rootId,
  teamId,
}: {
  rootId: string
  teamId?: string
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const navigate = useNavigate()
  useDataManagerValues(database.teams)
  const { jobs } = useVersionWork()
  const search = useVersionSearch(teamId ?? '')
  const phaseText = useSearchPhaseText()
  const searched = teamId && searchedFor(database, teamId)
  const status = search
    ? phaseText(search.phase)
    : jobs.some((job) => job.id === teamId && job.search)
      ? t('teamOpt.versions.statusSearchNext', 'Waiting for its search')
      : searched === 'found'
        ? t('teamOpt.versions.rotationFound', 'Rotation found')
        : searched === 'kept'
          ? t('teamOpt.versions.rotationKept', 'No better rotation found')
          : undefined
  const name = database.teams.get(rootId)?.name ?? ''
  const shownInTeams = teamId
    ? !!database.teams.get(teamId)?.showInTeams
    : false
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        columnGap: 1,
        rowGap: 0.5,
        px: { xs: 1.5, sm: 2 },
        py: 1,
        border: hairline,
        borderRadius: tokens.radius.panel,
        bgcolor: tokens.panel,
      }}
    >
      <Typography sx={{ ...type.label, flex: '1 1 240px', minWidth: 0 }}>
        {t('teamOpt.versions.noteVariant', {
          defaultValue:
            'A variant of {{name}}: its KQM settings are shared with it and its other variants.',
          name,
        })}
      </Typography>
      {status && (
        <Box
          sx={{
            ...type.label,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.875,
            minHeight: 30,
            mr: 0.5,
            ...(search && { color: giTokens.goldLight }),
          }}
        >
          {search && <SearchRing search={search} size={15} />}
          {status}
        </Box>
      )}
      {teamId && (
        <Tooltip
          arrow
          describeChild
          title={
            shownInTeams
              ? t(
                  'teamOpt.versions.hideFromTeamsTip',
                  'Shown on the main Teams tab: click to keep it only in Team variants'
                )
              : t(
                  'teamOpt.versions.showInTeamsTip',
                  'Hidden from the main Teams tab: click to also list it there'
                )
          }
        >
          <Button
            size="small"
            color="inherit"
            variant="outlined"
            startIcon={
              shownInTeams ? (
                <VisibilityOutlinedIcon sx={{ fontSize: '16px !important' }} />
              ) : (
                <VisibilityOffOutlinedIcon
                  sx={{ fontSize: '16px !important' }}
                />
              )
            }
            onClick={() => setShowInTeams(database, teamId, !shownInTeams)}
            sx={{
              minHeight: 30,
              textTransform: 'none',
              borderColor: shownInTeams
                ? alpha(giTokens.gold, 0.5)
                : tokens.hairlineStrong,
              color: shownInTeams ? giTokens.goldLight : 'text.secondary',
              bgcolor: shownInTeams ? alpha(giTokens.gold, 0.1) : 'transparent',
            }}
          >
            {shownInTeams
              ? t('teamOpt.versions.inTeams', 'In Teams')
              : t('teamOpt.versions.showInTeams', 'Show in Teams tab')}
          </Button>
        </Tooltip>
      )}
      <Button
        size="small"
        endIcon={<ArrowForwardIcon />}
        onClick={() => navigate(`/teams/${rootId}/kqm`)}
        sx={{ minHeight: 30 }}
      >
        {t('teamOpt.versions.openOriginal', 'Open the original')}
      </Button>
    </Box>
  )
}
