import { useDataManagerEntries } from '@genshin-optimizer/common/database-ui'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { CharacterContext, useDatabase } from '@genshin-optimizer/gi/db-ui'
import { countUse } from '@genshin-optimizer/gi/usage'
import AddRoundedIcon from '@mui/icons-material/AddRounded'
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded'
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded'
import GroupAddRoundedIcon from '@mui/icons-material/GroupAddRounded'
import { Box, Button, Typography } from '@mui/material'
import { useContext, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { removeLoadoutWithUndo } from '../../../util'
import { askConfirm } from '../../Confirm'
import { TeamCard } from '../../team/TeamCard'
import { showUndoToast } from '../../UndoToast'
import { LoadoutName } from '../LoadoutName'
import { NamedRow, RowAction, Rows, Section, TeamsMeta } from './parts'

/** The teams shown at first: the ones changed last */
const FIRST_TEAMS = 6

/**
 * The teams the character is in, and its loadouts (the settings a team uses it with: teams can share
 * one, and one can be left over from a deleted team)
 */
export function CharacterTeams() {
  const { t } = useTranslation(['page_character', 'ui'])
  const navigate = useNavigate()
  const database = useDatabase()
  const {
    character: { key: characterKey },
  } = useContext(CharacterContext)
  const teamChars = useDataManagerEntries(database.teamChars)
  const teams = useDataManagerEntries(database.teams)
  const [all, setAll] = useState(false)

  const { teamIds, loadouts } = useMemo(() => {
    const loadouts = teamChars
      .filter(([, { key }]) => key === characterKey)
      .map(([id, { name }]) => ({ id, name, teams: [] as string[] }))
    const byId = new Map(loadouts.map((loadout) => [loadout.id, loadout]))
    const teamIds: string[] = []
    for (const [teamId, { name, loadoutData }] of [...teams].sort(
      ([, a], [, b]) => b.lastEdit - a.lastEdit
    )) {
      const loadout = loadoutData.flatMap(
        (datum) => byId.get(datum?.teamCharId ?? '') ?? []
      )[0]
      if (!loadout) continue
      loadout.teams.push(name)
      teamIds.push(teamId)
    }
    loadouts.sort(
      (a, b) =>
        b.teams.length - a.teams.length ||
        a.name.localeCompare(b.name, undefined, { numeric: true })
    )
    return { teamIds, loadouts }
  }, [teamChars, teams, characterKey])

  const newTeam = (teamCharId: string) => {
    countUse('team-new')
    const teamId = database.teams.new()
    database.teams.set(teamId, (team) => {
      team.loadoutData[0] = { teamCharId } as LoadoutDatum
    })
    navigate(`/teams/${teamId}`)
  }
  const deleteLoadout = async ({ id, teams }: (typeof loadouts)[number]) => {
    if (
      teams.length &&
      !(await askConfirm({
        title: t('charContentModal.loadoutDelete', 'Delete this loadout?'),
        detail: t('charContentModal.loadoutDeleteTeams', {
          defaultValue_one:
            'A team uses it, {{names}}: the character leaves that team.',
          defaultValue_other:
            '{{count}} teams use it ({{names}}): the character leaves them.',
          count: teams.length,
          names: teams.slice(0, 5).join(', ') + (teams.length > 5 ? '…' : ''),
        }),
        action: t('ui:delete'),
        danger: true,
      }))
    )
      return
    showUndoToast({
      message: t('charContentModal.loadoutDeleted', 'Loadout deleted'),
      undo: removeLoadoutWithUndo(database, id),
    })
  }

  return (
    <>
      <Section
        title={t('charContentModal.teams', 'Teams')}
        count={teamIds.length}
        action={
          <Button
            size="small"
            color="inherit"
            startIcon={<AddRoundedIcon />}
            onClick={() => newTeam(database.teamChars.new(characterKey))}
          >
            {t('charContentModal.newTeam', 'New team')}
          </Button>
        }
      >
        {teamIds.length ? (
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns:
                'repeat(auto-fill, minmax(min(100%, 340px), 1fr))',
              gap: 1.5,
            }}
          >
            {(all ? teamIds : teamIds.slice(0, FIRST_TEAMS)).map((teamId) => (
              <TeamCard
                key={teamId}
                teamId={teamId}
                onClick={(member) =>
                  navigate(`/teams/${teamId}${member ? `/${member}` : ''}`)
                }
              />
            ))}
          </Box>
        ) : (
          <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>
            {t(
              'charContentModal.noTeams',
              'In no team yet. A team plays its rotation and finds the best build for it.'
            )}
          </Typography>
        )}
        {!all && teamIds.length > FIRST_TEAMS && (
          <Button color="inherit" onClick={() => setAll(true)} sx={{ mt: 1 }}>
            {t('charContentModal.allTeams', {
              defaultValue: 'Show all {{count}} teams',
              count: teamIds.length,
            })}
          </Button>
        )}
      </Section>
      {/* (one loadout, in a team: that team's page has all of it) */}
      {(loadouts.length > 1 || loadouts.some(({ teams }) => !teams.length)) && (
        <Section
          folded
          title={t('charContentModal.loadouts', 'Loadouts')}
          count={loadouts.length}
        >
          <Rows>
            {loadouts.map((loadout) => {
              const { id, name, teams } = loadout
              return (
                <NamedRow
                  key={id}
                  name={name}
                  shownName={
                    <LoadoutName name={name} characterKey={characterKey} />
                  }
                  onRename={(name) => database.teamChars.set(id, { name })}
                  meta={<TeamsMeta teams={teams.length} />}
                  actions={
                    <>
                      <RowAction
                        label={t(
                          'charContentModal.loadoutTeam',
                          'New team with it'
                        )}
                        onClick={() => newTeam(id)}
                      >
                        <GroupAddRoundedIcon fontSize="small" />
                      </RowAction>
                      <RowAction
                        label={t('charContentModal.duplicate', 'Duplicate')}
                        onClick={() => database.teamChars.duplicate(id)}
                      >
                        <ContentCopyRoundedIcon fontSize="small" />
                      </RowAction>
                      <RowAction
                        danger
                        label={t('ui:delete')}
                        onClick={() => deleteLoadout(loadout)}
                      >
                        <DeleteOutlineRoundedIcon fontSize="small" />
                      </RowAction>
                    </>
                  }
                />
              )
            })}
          </Rows>
        </Section>
      )}
    </>
  )
}
