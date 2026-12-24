import { InfoTooltipInline } from '@genshin-optimizer/common/ui'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import {
  type ArtifactSetKey,
  allArtifactSlotKeys,
} from '@genshin-optimizer/gi/consts'
import {
  TeamCharacterContext,
  useDatabase,
  useDBMeta,
} from '@genshin-optimizer/gi/db-ui'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { CharacterName, GearRatingLine } from '@genshin-optimizer/gi/ui'
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded'
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded'
import ViewModuleRoundedIcon from '@mui/icons-material/ViewModuleRounded'
import {
  Box,
  Button,
  Dialog,
  DialogContent,
  Skeleton,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import { useContext, useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'
import { tcGear } from '../Benchmark/rating'
import { BuildPill } from '../BuildSwitcher'
import { BuildTcContext } from '../BuildTcContext'
import { TcGear } from '../CharacterDisplay/Build/TcGear'
import { BuildGear, useGearScope } from '../CharacterDisplay/BuildGear'
import { openBuildStudio } from '../CharacterDisplay/BuildStudio'
import { BuildSets, wornSets } from '../SetLine'
import { MemberAvatar } from '../TeamOptimize/MemberAvatar'
import { DialogHead } from '../TeamOptimize/OptionTile'
import { hairline, tokens, type } from '../TeamOptimize/ui'
import { LevelsFields } from './LevelsFields'
import { MemberContexts } from './MemberContexts'

/**
 * A member's setup in one place, from wherever its team is shown: its levels, constellation and
 * talents, the build it plays with and that build's gear, all changed in place
 */
export function MemberDialog({
  teamId,
  member,
  teamData,
  onChangeCharacter,
  onClose,
}: {
  teamId: string
  member: TeamOptMember
  teamData: TeamData | undefined
  onChangeCharacter: () => void
  onClose: () => void
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const theme = useTheme()
  const phone = useMediaQuery(theme.breakpoints.down('sm'), { noSsr: true })
  const titleId = useId()
  const { characterKey, teamCharId } = member
  const known = !!teamData?.[characterKey]
  return (
    <Dialog
      open
      onClose={onClose}
      fullScreen={phone}
      fullWidth
      maxWidth={false}
      aria-labelledby={titleId}
      PaperProps={{
        sx: {
          maxWidth: { sm: 1080 },
          bgcolor: tokens.panel,
          backgroundImage: 'none',
          border: { sm: hairline },
          borderRadius: { xs: 0, sm: 2 },
        },
      }}
    >
      <DialogHead
        title={
          <>
            <MemberAvatar characterKey={characterKey} size={36} />
            <Box
              id={titleId}
              component="span"
              sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}
            >
              <CharacterName characterKey={characterKey} gender={gender} />
            </Box>
          </>
        }
        actions={
          <Button
            size="small"
            color="inherit"
            startIcon={<SwapHorizRoundedIcon />}
            onClick={onChangeCharacter}
            sx={{ flexShrink: 0 }}
          >
            {t('member.change', 'Change character')}
          </Button>
        }
        onClose={onClose}
      />
      <DialogContent sx={{ p: 0 }}>
        <MemberContexts
          teamId={teamId}
          teamCharId={teamCharId}
          teamData={teamData}
        >
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: {
                xs: 'minmax(0, 1fr)',
                md: '316px minmax(0, 1fr)',
              },
            }}
          >
            <Box
              sx={{
                p: tokens.pad,
                borderRight: { md: hairline },
                borderBottom: { xs: hairline, md: 'none' },
              }}
            >
              {known ? (
                <LevelsFields />
              ) : (
                <Skeleton variant="rounded" height={300} />
              )}
            </Box>
            <Box
              sx={{
                p: tokens.pad,
                minWidth: 0,
                display: 'grid',
                gap: 1.5,
                alignContent: 'start',
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <BuildPill
                  teamId={teamId}
                  teamCharId={teamCharId}
                  fullWidth
                  sx={{ flex: 1, minWidth: 0, maxWidth: '100%' }}
                  footer={(close) => (
                    <Button
                      size="small"
                      color="inherit"
                      startIcon={<ViewModuleRoundedIcon />}
                      onClick={() => {
                        close()
                        openBuildStudio(teamId, teamCharId)
                      }}
                    >
                      {t('buildSwitch.manage', 'All builds…')}
                    </Button>
                  )}
                />
                <Button
                  size="small"
                  color="inherit"
                  component={RouterLink}
                  to={`/teams/${teamId}/${characterKey}`}
                  endIcon={<ChevronRightRoundedIcon />}
                  sx={{ flexShrink: 0, height: 36 }}
                >
                  {t('member.openPage', 'Open its page')}
                </Button>
              </Box>
              <DialogGear member={member} />
            </Box>
          </Box>
        </MemberContexts>
      </DialogContent>
    </Dialog>
  )
}

function DialogGear({
  member: { characterKey, weaponId, artifactIds },
}: {
  member: TeamOptMember
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const { loadoutDatum } = useContext(TeamCharacterContext)
  const { buildTc } = useContext(BuildTcContext)
  const buildId =
    loadoutDatum.buildType === 'real' ? loadoutDatum.buildId : undefined
  const scope = useGearScope(buildId, characterKey)
  const pieces = allArtifactSlotKeys.map((slotKey) => {
    const id = artifactIds[slotKey]
    return id ? database.arts.get(id) : undefined
  })
  const sets = buildTc
    ? (Object.entries(buildTc.artifact.sets) as [ArtifactSetKey, number][])
    : wornSets(pieces)
  const rated = buildTc ? tcGear(buildTc) : pieces.some(Boolean) && pieces
  return (
    <>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          columnGap: 1.5,
          rowGap: 0.5,
          minHeight: 24,
        }}
      >
        <Typography
          component="h3"
          sx={{
            ...type.title,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.5,
          }}
        >
          {t('gear.title', 'Gear')}
          {!buildTc && <InfoTooltipInline title={scope} />}
        </Typography>
        {!buildTc?.directStats && (
          <BuildSets
            sets={sets}
            none={
              (buildTc || pieces.some(Boolean)) &&
              t('teamPage.noSet', 'No set effect')
            }
          />
        )}
        {rated && <GearRatingLine arts={rated} sx={{ ml: 'auto' }} />}
      </Box>
      {buildTc ? (
        <TcGear buildTc={buildTc} />
      ) : (
        <BuildGear
          buildId={buildId}
          weaponId={weaponId}
          artifactIds={artifactIds}
        />
      )}
    </>
  )
}
