import { teamOptUIData } from '@genshin-optimizer/engine/optimizers/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import type { TeamBuildsData } from '@genshin-optimizer/gi/ui'
import {
  BETA_KEYS,
  BETA_LABEL,
  CardImageDialog,
  makeBuildCardData,
  renderTeamBuildsCard,
  rollColorsOf,
  rvKeysOf,
  safeName,
  TEAM_BUILDS_WIDTH,
  teamBuildsHeight,
} from '@genshin-optimizer/gi/ui'
import { input } from '@genshin-optimizer/gi/wr'
import CollectionsOutlinedIcon from '@mui/icons-material/CollectionsOutlined'
import { Button, Tooltip, useMediaQuery, useTheme } from '@mui/material'
import type { TFunction } from 'i18next'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * "Team builds": one compact picture of every member's current build (the build each loadout
 * uses, with the character's own stats), among the team page's header actions
 */
export function TeamBuildsCardButton({ teamId }: { teamId: string }) {
  const { t } = useTranslation('page_team')
  const theme = useTheme()
  // like the other header actions: icon only on small screens
  const compact = !useMediaQuery(theme.breakpoints.up('sm'))
  const [open, setOpen] = useState(false)
  const label = t('teamBuilds.button', 'Team builds')
  const button = (
    <Button
      size="small"
      variant="contained"
      color="secondary"
      startIcon={compact ? undefined : <CollectionsOutlinedIcon />}
      aria-label={compact ? label : undefined}
      onClick={() => setOpen(true)}
      sx={compact ? { minWidth: 0, px: 1 } : {}}
    >
      {compact ? <CollectionsOutlinedIcon /> : label}
    </Button>
  )
  return (
    <>
      {compact ? <Tooltip title={label}>{button}</Tooltip> : button}
      {open && (
        <TeamBuildsDialog teamId={teamId} onClose={() => setOpen(false)} />
      )}
    </>
  )
}

function TeamBuildsDialog({
  teamId,
  onClose,
}: {
  teamId: string
  onClose: () => void
}) {
  const { t } = useTranslation([
    'page_team',
    'ui',
    'sheet_gen',
    'charNames_gen',
    'weaponNames_gen',
    'artifactNames_gen',
  ])
  const database = useDatabase()
  const { gender } = useDBMeta()
  const theme = useTheme()
  const team = useTeam(teamId)
  const teamName = team?.name ?? ''
  // the dialog opens at once (its placeholder), the members' data is built after that frame
  const [opened, setOpened] = useState(false)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(() => setOpened(true))
    })
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    }
  }, [])
  const memberCount = teamOptMembers(database, teamId).length

  const data = useMemo((): TeamBuildsData | undefined => {
    if (!opened) return undefined
    // (the members' builds as their loadouts use them; the cards show each one's own stats)
    const uiData = teamOptUIData(database, teamId, gender, initTeamOpt())
    if (!uiData) return undefined
    const rollColors = rollColorsOf(theme)
    // (unreleased content in it, its characters, weapons or sets: the picture says so)
    const keys = Object.entries(uiData).flatMap(([characterKey, build]) => [
      characterKey,
      String(build?.get(input.weapon.key).value ?? ''),
      ...allArtifactSlotKeys.map(
        (slotKey) =>
          database.arts.get(
            String(build?.get(input.art[slotKey].id).value ?? '')
          )?.setKey ?? ''
      ),
    ])
    const members = teamOptMembers(database, teamId).flatMap(
      ({ characterKey }) => {
        const build = uiData[characterKey]
        const card =
          build &&
          makeBuildCardData(build, {
            database,
            gender,
            t: t as unknown as TFunction,
            rollColors,
            rvKeys: rvKeysOf(database.charMeta.get(characterKey).rvFilter),
          })
        return card ? [card] : []
      }
    )
    return {
      name: teamName,
      members,
      labels: {
        title: t('page_team:teamBuilds.title', 'Team builds'),
        siteName: 'Stellar Optimizer',
        theorycraft: t(
          'ui:buildCard.noArtifacts',
          'This build has no artifacts of yours to show on a card'
        ),
      },
      ...(keys.some((key) => BETA_KEYS.has(key)) && { beta: BETA_LABEL }),
    }
  }, [opened, database, teamId, gender, theme, t, teamName])

  const render = useMemo(
    () => data && (() => renderTeamBuildsCard(data)),
    [data]
  )
  return (
    <CardImageDialog
      title={t('page_team:teamBuilds.title', 'Team builds')}
      alt={t('page_team:teamBuilds.alt', {
        defaultValue: 'The current builds of {{team}}',
        team: teamName,
      })}
      fileName={`${safeName(teamName)}-builds`}
      aspectRatio={`${TEAM_BUILDS_WIDTH} / ${teamBuildsHeight(memberCount || 4)}`}
      render={render}
      format="jpeg"
      onClose={onClose}
    />
  )
}
