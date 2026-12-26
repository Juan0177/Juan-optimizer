import { InfoTooltipInline } from '@genshin-optimizer/common/ui'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import { useDatabase, useTeam } from '@genshin-optimizer/gi/db-ui'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import {
  partyMoveSx,
  SheetSwitchesContext,
  useMemberDrag,
  useMoveMembers,
} from '@genshin-optimizer/gi/ui'
import AddRoundedIcon from '@mui/icons-material/AddRounded'
import Filter4Icon from '@mui/icons-material/Filter4'
import { alpha, Box, Button, ButtonBase, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EnemyCard } from '../Enemy/EnemyCard'
import { MemberDialog } from '../Members/MemberDialog'
import { useRoster } from '../Members/useRoster'
import { EquipTeamBuildsButton } from '../TeamOptimize/EquipBuilds'
import { focusSx, quickSx, tokens, type } from '../TeamOptimize/ui'
import { useTeamFigures } from '../TeamOptimize/useTeamFigures'
import { MemberColumn } from './MemberColumn'
import { TeamNotice } from './TeamNotice'
import { TeamWideBuffs } from './TeamWideBuffs'
import { useFoundDps } from './useFoundDps'
import { useMemberBuffs } from './useMemberBuffs'
import { useTeamSwitches } from './useTeamSwitches'

/**
 * A team's own page: what its line-up gives on the left, its enemy and members with what each gives
 * the team beside it. Its switches count on the members' Optimize tabs. `teamData`: the first
 * member's page
 */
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
  const { loadoutData } = useTeam(teamId)!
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
  const buffs = useMemberBuffs(teamId, teamData)
  const { switches, changed, reset } = useTeamSwitches(teamId, teamData)
  const roster = useRoster(teamId)
  const [editing, setEditing] = useState<string>()
  const edited = members.find((m) => m.teamCharId === editing)
  const first = members[0]
  const { moveMembers, said } = useMoveMembers()
  const { partyProps, gripProps, headProps, movable } = useMemberDrag({
    ids: loadoutData.map((datum) => datum?.teamCharId),
    onMove: (ids) => moveMembers(teamId, ids),
  })
  return (
    <SheetSwitchesContext.Provider value={switches}>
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
      {said}
      <Box
        sx={{
          display: 'grid',
          gap: { xs: 1.5, lg: 2 },
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            lg: '320px minmax(0, 1fr)',
          },
          alignItems: 'start',
        }}
      >
        {first && (
          <Box sx={{ gridColumn: '1 / -1' }}>
            <TeamNotice
              teamId={teamId}
              hasRotation={hasRotation}
              total={evaluation?.total}
              rotationTime={rotationTime}
              foundDps={foundDps}
            />
          </Box>
        )}
        {/* (on small screens after the members) */}
        <Box
          component="aside"
          sx={{
            order: { xs: 1, lg: 0 },
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 1.5,
          }}
        >
          <SectionHead title={t('teamSettings.buffsTitle')} />
          {first && teamData ? (
            <TeamWideBuffs
              teamId={teamId}
              characterKey={first.characterKey}
              teamData={teamData}
            />
          ) : (
            <Typography sx={type.label}>
              {t('teamSettings.buffsEmpty')}
            </Typography>
          )}
        </Box>
        <Box
          component="section"
          sx={{
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 1.5,
          }}
        >
          <EnemyCard teamId={teamId} />
          <SectionHead
            title={t('teamSettings.title')}
            info={t(
              'teamPage.membersInfoSwitches',
              'Below each member is what it gives the team. A switch there is set for every member’s Optimize tab; until you set one, it is as the rotation has it for most of the first member’s hits.'
            )}
          >
            {!!changed && (
              <Button size="small" color="inherit" onClick={reset}>
                {t('teamPage.resetSwitches', {
                  defaultValue: 'Reset {{count}} set by hand',
                  count: changed,
                })}
              </Button>
            )}
            <EquipTeamBuildsButton teamId={teamId} />
            <Button
              size="small"
              color="inherit"
              startIcon={<Filter4Icon />}
              onClick={roster.pickAll}
              // (the page's main action while the team is empty)
              sx={first ? undefined : giCtaSx}
            >
              {tk('quickSetup')}
            </Button>
          </SectionHead>
          <Box sx={{ containerType: 'inline-size' }}>
            <Box
              {...partyProps}
              sx={{
                ...partyMoveSx,
                display: 'grid',
                alignItems: 'start',
                columnGap: 1.5,
                rowGap: 2.5,
                gridTemplateColumns: 'minmax(0, 1fr)',
                '@container (min-width: 520px)': {
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                },
                '@container (min-width: 1000px)': {
                  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                },
              }}
            >
              {loadoutData.map((datum, index) => {
                const member = members.find(
                  (m) => m.teamCharId === datum?.teamCharId
                )
                return datum && member ? (
                  <MemberColumn
                    key={datum.teamCharId}
                    teamId={teamId}
                    member={member}
                    teamData={teamData}
                    buffs={
                      members.length > 1 ? buffs[member.characterKey] : null
                    }
                    first={member === first}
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
                    disabled={!!index && !first}
                  />
                )
              })}
            </Box>
          </Box>
        </Box>
      </Box>
    </SheetSwitchesContext.Provider>
  )
}

function SectionHead({
  title,
  info,
  children,
}: {
  title: ReactNode
  info?: ReactNode
  children?: ReactNode
}) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 1,
        minHeight: 34,
      }}
    >
      <Box
        sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mr: 'auto' }}
      >
        <Typography component="h2" sx={type.section}>
          {title}
        </Typography>
        {info && <InfoTooltipInline title={info} />}
      </Box>
      {children}
    </Box>
  )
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
