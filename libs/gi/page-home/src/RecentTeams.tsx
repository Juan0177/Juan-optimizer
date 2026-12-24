import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import {
  useBuildTc,
  useCharacter,
  useDatabase,
  useDBMeta,
  useTeam,
} from '@genshin-optimizer/gi/db-ui'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import {
  CharacterName,
  ConsBadge,
  iconAsset,
  LevelBadge,
  MemberArt,
  TeamLinks,
  TeamResonance,
  teamDps,
  teamLinkIconsSx,
} from '@genshin-optimizer/gi/ui'
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded'
import { alpha, Box, Button, ButtonBase, Typography } from '@mui/material'
import { visuallyHidden } from '@mui/utils'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'
import { SectionTitle } from './SectionTitle'
import { timeAgo } from './timeAgo'

const hairline = `1px solid ${giTokens.hairline}`
const focusSx = {
  '&.Mui-focusVisible': {
    outline: `2px solid ${giTokens.gold}`,
    outlineOffset: -2,
  },
} as const

/** The team edited last, large, and the ones before it a line each */
export function RecentTeams({ teamIds }: { teamIds: string[] }) {
  const { t } = useTranslation('page_home')
  const titleId = useId()
  const [latest, ...others] = teamIds
  return (
    <Box
      component="section"
      aria-labelledby={titleId}
      sx={{ containerType: 'inline-size' }}
    >
      <SectionTitle
        id={titleId}
        end={
          <Button
            size="small"
            variant="text"
            color="inherit"
            component={RouterLink}
            to="/teams"
            endIcon={<ChevronRightRoundedIcon />}
            sx={{ color: 'text.secondary' }}
          >
            {t('inventoryCard.allTeams')}
          </Button>
        }
      >
        {t('inventoryCard.recentTeams')}
      </SectionTitle>
      <LatestTeam teamId={latest} />
      {!!others.length && (
        <Box
          sx={{
            mt: 1.5,
            display: 'grid',
            gap: 1.5,
            gridTemplateColumns: 'minmax(0, 1fr)',
            '@container (min-width: 880px)': {
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            },
          }}
        >
          {others.map((teamId) => (
            <TeamLine key={teamId} teamId={teamId} />
          ))}
        </Box>
      )}
    </Box>
  )
}

function useMembers(teamId: string) {
  const database = useDatabase()
  const team = useTeam(teamId)
  const members = (team?.loadoutData ?? []).flatMap((datum) => {
    const key = datum && database.teamChars.get(datum.teamCharId)?.key
    return key ? [{ key, datum }] : []
  })
  const keys = members.map(({ key }) => key)
  return { team, members, keys, dps: teamDps(database, teamId, keys) }
}

function Edited({ at }: { at: number }) {
  const { t, i18n } = useTranslation('page_home')
  return (
    <span>
      {t('recent.edited', 'Edited {{ago}}', {
        ago: timeAgo(at, i18n.language),
      })}
    </span>
  )
}

function LatestTeam({ teamId }: { teamId: string }) {
  const { t } = useTranslation('page_home')
  const { team, members, keys, dps } = useMembers(teamId)
  if (!team) return null
  return (
    <Box
      sx={{
        borderRadius: '12px',
        overflow: 'hidden',
        bgcolor: giTokens.panel,
        border: hairline,
        containerType: 'inline-size',
      }}
    >
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: `repeat(${members.length}, minmax(0, 1fr))`,
          height: { xs: 148, sm: 196, lg: 236 },
        }}
      >
        {members.map(({ key, datum }) => (
          <MemberSlice
            key={datum.teamCharId}
            teamId={teamId}
            characterKey={key}
            datum={datum}
          />
        ))}
      </Box>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          columnGap: 1.5,
          rowGap: 1.25,
          px: 2,
          py: 1.5,
          '@container (max-width: 780px)': teamLinkIconsSx,
        }}
      >
        <Box sx={{ flex: '1 1 260px', minWidth: 0 }}>
          <Typography
            component="h3"
            noWrap
            title={team.name}
            sx={{
              fontSize: { xs: 18, sm: 20 },
              fontWeight: 650,
              letterSpacing: '-0.012em',
              lineHeight: 1.3,
            }}
          >
            {team.name}
          </Typography>
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              columnGap: 1.75,
              rowGap: 0.25,
              fontSize: 13,
              color: 'text.secondary',
            }}
          >
            <Edited at={team.lastEdit} />
            <TeamResonance characterKeys={keys} />
          </Box>
        </Box>
        <TeamLinks teamId={teamId} dps={dps} fill />
        <Button
          component={RouterLink}
          to={`/teams/${teamId}`}
          sx={[giCtaSx, { flexGrow: { xs: 1, sm: 0 } }]}
        >
          {t('hero.openTeam', 'Open team')}
        </Button>
      </Box>
    </Box>
  )
}

/** A member's part of the team's picture, opening their page */
function MemberSlice({
  teamId,
  characterKey,
  datum,
}: {
  teamId: string
  characterKey: CharacterKey
  datum: LoadoutDatum
}) {
  const { t } = useTranslation(['page_team', 'page_home'])
  const { gender } = useDBMeta()
  const character = useCharacter(characterKey)
  const buildTc = useBuildTc(datum.buildType === 'tc' ? datum.buildTcId : '')
  const levels = buildTc?.character ?? character
  return (
    <ButtonBase
      component={RouterLink}
      to={`/teams/${teamId}/${characterKey}`}
      sx={{
        position: 'relative',
        overflow: 'hidden',
        alignItems: 'flex-end',
        justifyContent: 'flex-start',
        textAlign: 'left',
        p: { xs: 1, sm: 1.5 },
        '& + &': { borderLeft: `1px solid ${giTokens.ink}` },
        '& .member-art': { transition: 'filter .16s' },
        '&:hover .member-art': { filter: 'brightness(1.14)' },
        ...focusSx,
      }}
    >
      <MemberArt
        characterKey={characterKey}
        zoom={2.75}
        byHeight
        anchorY={0.38}
        sizes="650px"
        className="member-art"
      />
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          inset: 0,
          background: `linear-gradient(to top, ${alpha(giTokens.ink, 0.86)}, ${alpha(giTokens.ink, 0)} 58%)`,
        }}
      />
      <Box sx={{ position: 'relative', minWidth: 0, maxWidth: '100%' }}>
        <Typography
          noWrap
          sx={{
            fontSize: { xs: 12.5, sm: 16 },
            fontWeight: 650,
            letterSpacing: '-0.01em',
          }}
        >
          <CharacterName characterKey={characterKey} gender={gender} />
        </Typography>
        {levels && (
          <Box
            sx={{ display: { xs: 'none', sm: 'flex' }, gap: 0.625, mt: 0.5 }}
          >
            <LevelBadge
              level={levels.level}
              prefix={t('teamOpt.result.levelShort', 'Lv.')}
            />
            <ConsBadge value={levels.constellation} />
          </Box>
        )}
      </Box>
    </ButtonBase>
  )
}

/** An earlier team: who is in it, its name, and its optimizers */
function TeamLine({ teamId }: { teamId: string }) {
  const { gender } = useDBMeta()
  const { team, members, dps } = useMembers(teamId)
  if (!team) return null
  return (
    <Box
      sx={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        minWidth: 0,
        p: 1.25,
        borderRadius: '12px',
        bgcolor: giTokens.panel,
        border: hairline,
        containerType: 'inline-size',
        transition: 'border-color .12s, background-color .12s',
        '&:hover': {
          borderColor: giTokens.hairlineStrong,
          bgcolor: giTokens.panelRaised,
        },
      }}
    >
      <ButtonBase
        component={RouterLink}
        to={`/teams/${teamId}`}
        sx={{
          flex: 1,
          minWidth: 0,
          display: 'grid',
          gridTemplate: '"faces name" auto "faces time" auto / auto 1fr',
          columnGap: 1.5,
          textAlign: 'left',
          borderRadius: '8px',
          ...focusSx,
          // (the whole line opens the team, but for its links)
          '&::before': { content: '""', position: 'absolute', inset: 0 },
          // (little room: the name over the faces, so it can be read whole)
          '@container (max-width: 520px)': {
            gridTemplate: '"name name" auto "faces time" auto / auto 1fr',
            rowGap: 0.75,
            alignItems: 'center',
          },
        }}
      >
        <Box sx={{ gridArea: 'faces', display: 'flex', gap: '3px' }}>
          {members.map(({ key, datum }) => (
            <Box
              key={datum.teamCharId}
              component="img"
              src={iconAsset(key, gender)}
              alt=""
              loading="lazy"
              decoding="async"
              sx={{
                width: 40,
                height: 40,
                borderRadius: '8px',
                bgcolor: alpha(giTokens.parchment, 0.07),
                objectFit: 'cover',
                '@container (max-width: 520px)': { width: 32, height: 32 },
              }}
            />
          ))}
        </Box>
        <Typography
          noWrap
          title={team.name}
          sx={{ gridArea: 'name', fontSize: 14.5, fontWeight: 600 }}
        >
          {team.name}
        </Typography>
        {/* (left out where it does not fit whole: it wraps out of sight) */}
        <Typography
          sx={{
            gridArea: 'time',
            display: 'flex',
            flexWrap: 'wrap',
            height: '1.5em',
            overflow: 'hidden',
            whiteSpace: 'nowrap',
            lineHeight: 1.5,
            fontSize: 12.5,
            color: 'text.secondary',
            '&::before': { content: '""', height: '1.5em' },
          }}
        >
          <Edited at={team.lastEdit} />
        </Typography>
      </ButtonBase>
      <Box
        sx={{
          position: 'relative',
          flexShrink: 0,
          // (then the optimizers by their icons, the words still read out)
          '@container (max-width: 700px)': teamLinkIconsSx,
          '@container (max-width: 520px)': {
            '& .team-link-label': visuallyHidden,
          },
          '@container (max-width: 440px)': {
            '& .team-link-unit': visuallyHidden,
          },
        }}
      >
        <TeamLinks teamId={teamId} dps={dps} short />
      </Box>
    </Box>
  )
}
