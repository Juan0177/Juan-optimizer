import { InfoTooltipInline } from '@genshin-optimizer/common/ui'
import { teamOptSheetUIData } from '@genshin-optimizer/engine/optimizers/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import {
  partyMoveSx,
  useMemberDrag,
  useMoveMembers,
} from '@genshin-optimizer/gi/ui'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import AddRoundedIcon from '@mui/icons-material/AddRounded'
import Filter4Icon from '@mui/icons-material/Filter4'
import { alpha, Box, Button, ButtonBase, Typography } from '@mui/material'
import { startTransition, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { buffEntries } from '../Buffs/entries'
import { EnemyCard } from '../Enemy/EnemyCard'
import { MemberDialog } from '../Members/MemberDialog'
import { useRoster } from '../Members/useRoster'
import { EquipTeamBuildsButton } from '../TeamOptimize/EquipBuilds'
import { focusSx, quickSx, tokens, type } from '../TeamOptimize/ui'
import { useTeamFigures } from '../TeamOptimize/useTeamFigures'
import { LineupEffects } from './LineupEffects'
import { MemberCard } from './MemberCard'
import { TeamStrip } from './TeamStrip'
import { useFoundDps } from './useFoundDps'

/** A team's own page: its DPS and rotation, its members with their builds, and its enemy */
export default function TeamPage({
  teamId,
  teamData,
}: {
  teamId: string
  teamData: TeamData | undefined
}) {
  const { t } = useTranslation('page_team')
  const { t: tk } = useTranslation('teams_gen')
  const database = useDatabase()
  const team = useTeam(teamId)!
  const { loadoutData } = team
  const members = useMemo(
    () => teamOptMembers(database, teamId),
    [database, teamId, loadoutData, teamData]
  )
  const figures = useTeamFigures(teamId, teamData)
  const { hasRotation, evaluation, evaluatedTime: rotationTime } = figures
  const foundDps = useFoundDps(
    teamId,
    figures,
    evaluation && evaluation.total / rotationTime
  )
  const groups = useMemo(
    () => (teamData ? buffEntries(teamData) : []),
    [teamData]
  )
  const sheets = useSheets(teamId, teamData)
  const roster = useRoster(teamId)
  const [editing, setEditing] = useState<string>()
  const edited = members.find((m) => m.teamCharId === editing)
  const hasMembers = !!members.length
  const { moveMembers, said } = useMoveMembers()
  const { partyProps, gripProps, headProps, movable } = useMemberDrag({
    ids: loadoutData.map((datum) => datum?.teamCharId),
    onMove: (ids) => moveMembers(teamId, ids),
  })
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      {roster.dialogs}
      {edited && (
        <MemberDialog
          teamId={teamId}
          member={edited}
          teamData={teamData}
          onChangeCharacter={() => {
            setEditing(undefined)
            roster.actionsOf(edited.teamCharId).onChangeCharacter()
          }}
          onClose={() => setEditing(undefined)}
        />
      )}
      {hasMembers && (
        <TeamStrip
          teamId={teamId}
          members={members}
          hasRotation={hasRotation}
          total={evaluation?.total}
          rotationTime={rotationTime}
          foundDps={foundDps}
        />
      )}
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          columnGap: 1,
          rowGap: 0.5,
          minHeight: 34,
          mt: 0.5,
        }}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.75,
            mr: { xs: 'auto', sm: 1.5 },
          }}
        >
          <Typography component="h2" sx={type.section}>
            {t('teamPage.members', 'Members')}
          </Typography>
          {hasMembers && (
            <InfoTooltipInline
              title={t(
                'teamPage.membersInfo',
                'Stats as in the game’s character menu, without the team’s buffs. Those count in the DPS, and on each character’s own page.'
              )}
            />
          )}
        </Box>
        <Box
          sx={{
            mr: { sm: 'auto' },
            minWidth: 0,
            // (on a phone under the title and its buttons)
            order: { xs: 1, sm: 0 },
            flexBasis: { xs: '100%', sm: 'auto' },
          }}
        >
          <LineupEffects groups={groups} />
        </Box>
        <EquipTeamBuildsButton teamId={teamId} />
        <Button
          size="small"
          color="inherit"
          startIcon={<Filter4Icon />}
          onClick={roster.pickAll}
          // (the page's main action while the team is empty)
          sx={hasMembers ? undefined : giCtaSx}
        >
          {tk('quickSetup')}
        </Button>
      </Box>
      {said}
      <Box sx={{ containerType: 'inline-size' }}>
        <Box
          {...partyProps}
          sx={{
            ...partyMoveSx,
            display: 'grid',
            gap: 1.5,
            gridTemplateColumns: 'minmax(0, 1fr)',
            '@container (min-width: 880px)': {
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            },
          }}
        >
          {loadoutData.map((datum, index) => {
            const member = members.find(
              (m) => m.teamCharId === datum?.teamCharId
            )
            return datum && member ? (
              <MemberCard
                key={datum.teamCharId}
                teamId={teamId}
                member={member}
                teamData={teamData}
                sheet={sheets?.[member.characterKey]}
                damage={
                  evaluation && (evaluation.members[member.characterKey] ?? 0)
                }
                total={evaluation?.total}
                rotationTime={rotationTime}
                hasRotation={hasRotation}
                actions={roster.actionsOf(datum.teamCharId)}
                onEdit={() => setEditing(datum.teamCharId)}
                grip={movable ? gripProps(datum.teamCharId) : undefined}
                head={headProps(datum.teamCharId)}
              />
            ) : (
              <EmptySlot
                // biome-ignore lint/suspicious/noArrayIndexKey: empty places have no id
                key={index}
                onClick={() => roster.pick(index)}
                // the first place is filled before the others
                disabled={!!index && !hasMembers}
              />
            )
          })}
        </Box>
      </Box>
      {hasMembers && <EnemyCard teamId={teamId} />}
    </Box>
  )
}

/** Each member's own stats, without buffs: worked out after the page paints, the last ones kept */
function useSheets(teamId: string, teamData: TeamData | undefined) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const [sheets, setSheets] = useState<Partial<Record<CharacterKey, UIData>>>()
  useEffect(() => {
    if (!teamData) return undefined
    const id = setTimeout(() => {
      const next = teamOptSheetUIData(database, teamId, gender, initTeamOpt())
      startTransition(() => setSheets(next))
    }, 60)
    return () => clearTimeout(id)
  }, [database, teamId, gender, teamData])
  return sheets
}

function EmptySlot({
  onClick,
  disabled,
}: {
  onClick: () => void
  disabled: boolean
}) {
  const { t } = useTranslation('page_team')
  return (
    <ButtonBase
      onClick={onClick}
      disabled={disabled}
      sx={(theme) => ({
        minHeight: 148,
        flexDirection: 'column',
        gap: 0.5,
        fontSize: 14,
        fontWeight: 600,
        color: 'text.secondary',
        borderRadius: tokens.radius.panel,
        border: `1px dashed ${alpha(giTokens.parchment, 0.2)}`,
        ...quickSx,
        ...focusSx,
        '&:hover': {
          color: 'text.primary',
          borderColor: alpha(giTokens.parchment, 0.4),
          bgcolor: alpha(theme.palette.text.primary, 0.03),
        },
        '&.Mui-disabled': { opacity: 0.45 },
      })}
    >
      <AddRoundedIcon sx={{ fontSize: 28 }} />
      {t('teamSettings.addCharBtn')}
      {disabled && (
        <Box component="span" sx={{ fontSize: 12, fontWeight: 400 }}>
          {t('teamSettings.addFirstChar', 'After the first character')}
        </Box>
      )}
    </ButtonBase>
  )
}
