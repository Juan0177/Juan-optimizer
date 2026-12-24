import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  CharacterContext,
  TeamCharacterContext,
  type TeamCharacterContextObj,
  useBuildTc,
  useCharacter,
  useDatabase,
  useTeam,
  useTeamChar,
} from '@genshin-optimizer/gi/db-ui'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { DataContext } from '@genshin-optimizer/gi/ui'
import type { ReactNode } from 'react'
import { useMemo } from 'react'
import { GearRatingProvider } from '../Benchmark/GearRatingProvider'
import type { BuildTcContexObj, SetBuildTcAction } from '../BuildTcContext'
import { BuildTcContext } from '../BuildTcContext'

/** A member's contexts, for its builds, gear and levels shown outside its own page */
export function MemberContexts({
  teamId,
  teamCharId,
  teamData,
  missing = null,
  children,
}: {
  teamId: string
  teamCharId: string
  /** (what needs the member's data waits for it) */
  teamData?: TeamData
  /** Shown when the member or its character is gone (removed meanwhile) */
  missing?: ReactNode
  children: ReactNode
}) {
  const database = useDatabase()
  const team = useTeam(teamId)
  const teamChar = useTeamChar(teamCharId)
  const characterKey = (teamChar?.key ?? '') as CharacterKey
  const character = useCharacter(characterKey)
  const loadoutDatum = team?.loadoutData.find(
    (datum) => datum?.teamCharId === teamCharId
  )
  const buildTcId =
    loadoutDatum?.buildType === 'tc' ? loadoutDatum.buildTcId : ''
  const buildTc = useBuildTc(buildTcId)
  const value = useMemo<TeamCharacterContextObj | undefined>(
    () =>
      team && teamChar && loadoutDatum
        ? { teamId, team, teamCharId, teamChar, loadoutDatum }
        : undefined,
    [teamId, team, teamCharId, teamChar, loadoutDatum]
  )
  const characterValue = useMemo(
    () => (character ? { character } : undefined),
    [character]
  )
  const buildTcValue = useMemo(
    () =>
      ({
        buildTc: buildTcId ? buildTc : undefined,
        setBuildTc: (data: SetBuildTcAction) => {
          database.buildTcs.set(buildTcId, data)
        },
      }) as BuildTcContexObj,
    [database, buildTcId, buildTc]
  )
  const data = teamData?.[characterKey]?.target
  const dataValue = useMemo(
    () => data && teamData && { data, teamData },
    [data, teamData]
  )
  if (!value || !characterValue) return missing
  return (
    <TeamCharacterContext.Provider value={value}>
      <CharacterContext.Provider value={characterValue}>
        <BuildTcContext.Provider value={buildTcValue}>
          <GearRatingProvider teamId={teamId} characterKey={characterKey}>
            {dataValue ? (
              <DataContext.Provider value={dataValue}>
                {children}
              </DataContext.Provider>
            ) : (
              children
            )}
          </GearRatingProvider>
        </BuildTcContext.Provider>
      </CharacterContext.Provider>
    </TeamCharacterContext.Provider>
  )
}
