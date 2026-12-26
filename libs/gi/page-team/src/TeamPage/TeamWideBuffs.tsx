import { ColorText, InfoTooltipInline } from '@genshin-optimizer/common/ui'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamCharacterContextObj } from '@genshin-optimizer/gi/db-ui'
import { TeamCharacterContext, useTeam } from '@genshin-optimizer/gi/db-ui'
import type { IResonance } from '@genshin-optimizer/gi/sheets'
import {
  getMoonsignSheet,
  hexereiSheet,
  reactionConditionals,
  resonanceSheets,
} from '@genshin-optimizer/gi/sheets'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import {
  DataContext,
  DocumentDisplay,
  denseFieldsSx,
} from '@genshin-optimizer/gi/ui'
import { input, one, tally } from '@genshin-optimizer/gi/wr'
import { Box, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useContext, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { hairline, tokens, type } from '../TeamOptimize/ui'

/**
 * What the line-up itself gives, with its switches: resonance, Moonsign, Hexerei and reactions. One
 * that this line-up does not have is its title only
 */
export function TeamWideBuffs({
  teamId,
  characterKey,
  teamData,
}: {
  teamId: string
  /** Whose page `teamData` is */
  characterKey: CharacterKey
  teamData: TeamData
}) {
  const team = useTeam(teamId)!
  const data = teamData[characterKey]?.target
  const dataContext = useMemo(
    () => data && { data, teamData },
    [data, teamData]
  )
  const teamContext = useMemo(
    () =>
      // (the switches here are the team's)
      ({
        teamId,
        team,
        teamCharId: '',
        teamChar: {},
      }) as TeamCharacterContextObj,
    [team, teamId]
  )
  if (!dataContext) return null
  return (
    <DataContext.Provider value={dataContext}>
      <TeamCharacterContext.Provider value={teamContext}>
        <ElementalResonance members={Object.keys(teamData).length} />
        <Moonsign />
        <Hexerei />
        <Reactions />
      </TeamCharacterContext.Provider>
    </DataContext.Provider>
  )
}

function Group({
  title,
  info,
  count,
  active,
  children,
}: {
  title: ReactNode
  info?: ReactNode
  count?: { has: number; of: number }
  active: boolean
  children?: ReactNode
}) {
  return (
    <Box
      component="section"
      sx={{
        borderRadius: tokens.radius.panel,
        bgcolor: tokens.panel,
        border: hairline,
        ...(!active && { opacity: 0.6 }),
      }}
    >
      <Typography
        component="h3"
        sx={{
          ...type.title,
          display: 'flex',
          alignItems: 'center',
          gap: 0.75,
          px: 1.5,
          py: 1.125,
        }}
      >
        {title}
        {count && (
          <ColorText color={count.has >= count.of ? 'success' : 'warning'}>
            {count.has}/{count.of}
          </ColorText>
        )}
        {info && <InfoTooltipInline title={info} />}
      </Typography>
      {active && (
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: 1,
            p: 1,
            borderTop: hairline,
          }}
        >
          {children}
        </Box>
      )}
    </Box>
  )
}

function ElementalResonance({ members }: { members: number }) {
  const { t } = useTranslation(['page_character', 'page_team'])
  const { data } = useContext(DataContext)
  const active = resonanceSheets.filter((resonance) => resonance.canShow(data))
  return (
    <Group
      active
      title={t('tabTeambuff.team_reso')}
      count={{ has: members, of: 4 }}
      info={t('tabTeambuff.resonance_tip')}
    >
      {active.length ? (
        active.map((resonance, i) => (
          <Resonance key={i} resonance={resonance} />
        ))
      ) : (
        <Typography sx={{ ...type.label, px: 0.5, py: 0.25 }}>
          {t('page_team:teamSettings.noResonance')}
        </Typography>
      )}
    </Group>
  )
}

function Moonsign() {
  const { t } = useTranslation('sheet_gen')
  const { data, teamData } = useContext(DataContext)
  // (whose stats it goes by)
  const from = data.get(input.nonStacking.moonsignascend).value as
    | CharacterKey
    | undefined
  const has = data.get(tally.moonsign).value
  return (
    <Group active={has >= 1} title={t('moonsign')} count={{ has, of: 2 }}>
      <Resonance resonance={getMoonsignSheet(from && teamData[from]?.target)} />
    </Group>
  )
}

function Hexerei() {
  const { t } = useTranslation('sheet_gen')
  const { data } = useContext(DataContext)
  const has = data.get(tally.hexerei).value
  return (
    <Group active={has >= 2} title={t('hexerei')} count={{ has, of: 2 }}>
      <Resonance resonance={hexereiSheet} />
    </Group>
  )
}

function Reactions() {
  const { t } = useTranslation('sheet')
  const { data } = useContext(DataContext)
  return (
    <Group
      active={reactionConditionals.some(
        ({ canShow }) => data.get(canShow ?? one).value
      )}
      title={t('elementalReaction.name')}
    >
      <Box sx={denseFieldsSx}>
        <DocumentDisplay sections={reactionConditionals} teamBuffOnly compact />
      </Box>
    </Group>
  )
}

function Resonance({
  resonance: { name, desc, icon, sections },
}: {
  resonance: IResonance
}) {
  return (
    <Box sx={{ borderRadius: tokens.radius.inset, bgcolor: tokens.raised }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.75,
          px: 1.25,
          py: 1,
          fontSize: 14,
          fontWeight: 600,
        }}
      >
        <span>{name}</span>
        <InfoTooltipInline title={desc} />
        <Box component="span" sx={{ display: 'inline-flex', ml: 'auto' }}>
          {icon}
        </Box>
      </Box>
      <Box
        sx={{
          px: 1.25,
          pb: 1.25,
          '&:empty': { display: 'none' },
          ...denseFieldsSx,
        }}
      >
        <DocumentDisplay sections={sections} teamBuffOnly hideHeader flat />
      </Box>
    </Box>
  )
}
