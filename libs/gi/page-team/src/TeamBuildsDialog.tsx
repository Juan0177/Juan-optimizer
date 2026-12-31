import { teamOptUIData } from '@genshin-optimizer/engine/optimizers/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import { BETA_KEYS, BETA_LABEL } from '@genshin-optimizer/gi/share-picture'
import type { TeamBuildsData } from '@genshin-optimizer/gi/ui'
import {
  CardImageDialog,
  makeBuildCardData,
  PictureWords,
  renderTeamBuildsCard,
  rollColorsOf,
  rvKeysOf,
  safeName,
  TEAM_BUILDS_WIDTH,
  teamBuildsHeight,
  useShareName,
} from '@genshin-optimizer/gi/ui'
import { input } from '@genshin-optimizer/gi/wr'
import { useTheme } from '@mui/material'
import type { TFunction } from 'i18next'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * One compact picture of every member's current build (the build each loadout uses, with the
 * character's own stats)
 */
export function TeamBuildsDialog({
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
  const [named, setNamed] = useShareName()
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
    () =>
      data &&
      (() => renderTeamBuildsCard(named ? data : { ...data, name: '' })),
    [data, named]
  )
  return (
    <CardImageDialog
      use="picture-team-builds"
      title={t('page_team:teamBuilds.title', 'Team builds')}
      alt={t('page_team:teamBuilds.alt', {
        defaultValue: 'The current builds of {{team}}',
        team: teamName,
      })}
      fileName={`${named ? safeName(teamName) : 'team'}-builds`}
      aspectRatio={`${TEAM_BUILDS_WIDTH} / ${teamBuildsHeight(memberCount || 4)}`}
      render={render}
      header={<PictureWords name={named} onName={setNamed} />}
      format="jpeg"
      onClose={onClose}
    />
  )
}
