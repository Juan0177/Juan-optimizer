import { useTitle } from '@genshin-optimizer/common/ui'
import {
  followAssumedRotation,
  memberPage,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocGenderedCharKey } from '@genshin-optimizer/gi/consts'
import type { GeneratedBuild, Team } from '@genshin-optimizer/gi/db'
import type { CharacterContextObj } from '@genshin-optimizer/gi/db-ui'
import {
  CharacterContext,
  TeamCharacterContext,
  type TeamCharacterContextObj,
  useBuildTc,
  useCharacter,
  useDatabase,
  useDBMeta,
  useTeam,
  useTeamChar,
} from '@genshin-optimizer/gi/db-ui'
import {
  preloadNamespaces,
  teamPageNamespaces,
} from '@genshin-optimizer/gi/i18n'
import {
  type ChartData,
  DataContext,
  type dataContextObj,
  FormulaDataWrapper,
  GraphContext,
  type GraphContextObj,
  OptTargetWrapper,
  provideMemberPages,
  useTeamDataNoContext,
} from '@genshin-optimizer/gi/ui'
import { Box, Skeleton } from '@mui/material'
import {
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import {
  Navigate,
  Route,
  Routes,
  useMatch,
  useNavigate,
  useParams,
} from 'react-router-dom'
import { GearRatingProvider } from './Benchmark/GearRatingProvider'
import { AssumingRotation } from './Benchmark/usefulStats'
import type { BuildTcContexObj, SetBuildTcAction } from './BuildTcContext'
import { BuildTcContext } from './BuildTcContext'
import { BuildStudioHost } from './CharacterDisplay/BuildStudio'
import Content from './CharacterDisplay/Content'
import { RotationTargetProvider } from './CharacterDisplay/RotationTarget'
import { kqmTheorycraftingEnabled } from './featureFlags'
import { shareIdOfTeam } from './share/guest'
import { shareIdIn } from './share/linkData'
import { SharedTeam } from './share/SharedTeam'
import TeamCharacterSelector from './TeamCharacterSelector'
import TeamBuildWorkspace from './TeamOptimize'
import { useAssumedRotation } from './TeamOptimize/useAssumedRotation'
import TeamPage from './TeamPage'

provideMemberPages({ memberPage, followAssumedRotation })

/** `/teams/:teamId/optimize`: Team Optimize (no character key is lowercase) */
const TEAM_OPT_PATH = 'optimize'
const KQM_PATH = 'kqm'
/**
 * `/teams/:teamId/kqm-compare`: the former KQM Compare (its comparison card is now in KQM
 * Theorycrafting's versions panel): its links open KQM Theorycrafting
 */
const KQM_COMPARE_PATH = 'kqm-compare'

/** `/teams/:teamId/…`, and `/t/:shareId`: a shared team, opened in a database of its own */
export default function PageTeam() {
  const { teamId, shareId: end = shareIdOfTeam(teamId) } = useParams<{
    teamId?: string
    shareId?: string
  }>()
  const shareId = useMemo(() => end && shareIdIn(end), [end])
  return shareId ? (
    <SharedTeam key={shareId} shareId={shareId} teamId={teamId}>
      <OpenTeam />
    </SharedTeam>
  ) : (
    <OpenTeam />
  )
}

function OpenTeam() {
  const { teamId } = useParams<{ teamId?: string }>()
  const kqmRoute = useMatch({ path: '/teams/:teamId/kqm', end: false })
  const kqmCompareRoute = useMatch({
    path: `/teams/:teamId/${KQM_COMPARE_PATH}`,
    end: false,
  })
  const team = useTeam(teamId ?? '')
  if (!team || !teamId) return <Navigate to="/teams" replace />
  if ((kqmRoute || kqmCompareRoute) && !kqmTheorycraftingEnabled)
    return <Navigate to={`/teams/${teamId}/optimize`} replace />
  if (kqmCompareRoute) return <Navigate to={`/teams/${teamId}/kqm`} replace />

  return (
    <Box display="flex" flexDirection="column" gap={1}>
      <Suspense
        fallback={<Skeleton variant="rectangular" width="100%" height={1000} />}
      >
        <Page key={teamId} teamId={teamId} team={team} />
      </Suspense>
      <BuildStudioHost teamId={teamId} />
    </Box>
  )
}

const fallback = <Skeleton variant="rectangular" width="100%" height={1000} />
// Stored per teamCharId
const chartDataAll: Record<string, ChartData> = {}
const graphBuildAll: Record<string, GeneratedBuild[]> = {}

function Page({ teamId, team }: { teamId: string; team: Team }) {
  const database = useDatabase()
  const navigate = useNavigate()
  const { gender } = useDBMeta()

  const { loadoutData } = team
  // use the current URL as the "source of truth" for characterKey and tab.
  const {
    params: { characterKey: characterKeyRaw },
  } = useMatch({ path: '/teams/:teamId/:characterKey', end: false }) ?? {
    params: {},
  }
  const {
    params: { tab },
  } = useMatch({ path: '/teams/:teamId/:characterKey/:tab' }) ?? {
    params: {},
  }

  // validate characterKey
  const loadoutDatum = useMemo(() => {
    const loadoutDatum = loadoutData.find(
      (loadoutDatum) =>
        loadoutDatum?.teamCharId &&
        database.teamChars.get(loadoutDatum.teamCharId)?.key === characterKeyRaw
    )

    return loadoutDatum
  }, [loadoutData, database.teamChars, characterKeyRaw])

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [])
  const isTeamOpt = characterKeyRaw === TEAM_OPT_PATH
  const isKqm = kqmTheorycraftingEnabled && characterKeyRaw === KQM_PATH
  const isTeamBuild = isTeamOpt || isKqm
  useEffect(() => {
    if (characterKeyRaw && !loadoutDatum && !isTeamBuild)
      navigate('', { replace: true })
  }, [characterKeyRaw, loadoutDatum, navigate, isTeamBuild])

  const teamCharId = loadoutDatum?.teamCharId
  const characterKey = database.teamChars.get(teamCharId)?.key

  const teamChar = useTeamChar(teamCharId ?? '')

  // Request the namespaces of the page and of every team member (character, weapon, artifact
  // sets) at once. Otherwise they are fetched one network round trip at a time as the nested
  // sheets render (12 sequential rounds for a 4-character team).
  useMemo(() => {
    const namespaces = [...teamPageNamespaces]
    for (const datum of loadoutData) {
      if (!datum) continue
      const charKey = database.teamChars.get(datum.teamCharId)?.key
      // Traveler namespaces are named per element/gender; let them load on demand.
      if (charKey && !charKey.startsWith('Traveler'))
        namespaces.push(`char_${charKey}_gen`)
      const weaponKey = database.teams.getLoadoutWeapon(datum)?.key
      if (weaponKey) namespaces.push(`weapon_${weaponKey}_gen`)
      for (const artId of Object.values(
        database.teams.getLoadoutArtifactIds(datum)
      )) {
        const setKey = artId && database.arts.get(artId)?.setKey
        if (setKey) namespaces.push(`artifact_${setKey}_gen`)
      }
    }
    preloadNamespaces(namespaces)
  }, [database, loadoutData])

  const { t } = useTranslation([
    'charNames_gen',
    'page_character',
    'page_team',
    'tooltips_gen',
    'sheet_gen',
    'juanlab',
  ])

  useTitle(
    useMemo(() => {
      if (isKqm) return `${team.name} - ${t('page_team:teamOpt.kqm.tab')}`
      if (isTeamOpt) return `${team.name} - ${t('page_team:teamOpt.title')}`
      const charName = characterKey
        ? t(
            `charNames_gen:${charKeyToLocGenderedCharKey(characterKey, gender)}`
          )
        : t('page_team:teamSettings.tab.teamShort', 'Team')
      const tabName = tab
        ? t(`page_character:tabs.${tab}`)
        : characterKey
          ? t('page_character:tabs.overview')
          : tab
      return tabName
        ? `${team.name} - ${charName} - ${tabName}`
        : `${team.name} - ${charName}`
    }, [t, team.name, characterKey, gender, tab, isTeamOpt, isKqm])
  )

  const teamCharacterContextValue: TeamCharacterContextObj | undefined =
    useMemo(() => {
      if (!teamCharId || !teamChar || !loadoutDatum) return undefined
      return {
        teamId,
        team,
        teamCharId,
        teamChar,
        loadoutDatum,
      }
    }, [teamId, team, teamCharId, teamChar, loadoutDatum])

  // (the team's own page: as its first member's pages, which its switches are for)
  const pageCharId =
    teamCharId ??
    (isTeamBuild ? '' : (loadoutData.find((datum) => datum)?.teamCharId ?? ''))
  const teamData = useTeamDataNoContext(teamId, pageCharId)
  const { target: charUIData } =
    (characterKey && teamData?.[characterKey]) ?? {}
  const assuming = useAssumedRotation(
    teamId,
    teamData,
    isTeamBuild ? 'never' : teamCharId ? 'now' : 'idle'
  )

  const dataContextValue: dataContextObj | undefined = useMemo(() => {
    if (!teamData || !charUIData) return undefined
    return {
      data: charUIData,
      teamData,
      compareData: undefined,
    }
  }, [charUIData, teamData])

  return (
    <AssumingRotation.Provider value={assuming}>
      <Box sx={{ display: 'flex', flexDirection: 'column' }}>
        <TeamCharacterSelector
          teamId={teamId}
          characterKey={characterKey}
          tab={tab}
          teamBuildMode={isKqm ? 'kqm' : isTeamOpt ? 'inventory' : undefined}
        />
        {isTeamBuild ? (
          <TeamBuildWorkspace
            key={teamId}
            teamId={teamId}
            teamData={teamData}
            mode={isKqm ? 'kqm' : 'inventory'}
          />
        ) : !teamCharacterContextValue ? (
          <TeamPage teamId={teamId} teamData={teamData} />
        ) : dataContextValue && !assuming ? (
          <TeamCharacterContext.Provider value={teamCharacterContextValue}>
            <DataContext.Provider value={dataContextValue}>
              <InnerContent tab={tab} />
            </DataContext.Provider>
          </TeamCharacterContext.Provider>
        ) : (
          fallback
        )}
      </Box>
    </AssumingRotation.Provider>
  )
}
function InnerContent({ tab }: { tab?: string }) {
  const database = useDatabase()
  const {
    teamId,
    teamCharId,
    teamChar: { key: characterKey },
    loadoutDatum,
  } = useContext(TeamCharacterContext)
  const character = useCharacter(characterKey as CharacterKey)
  const CharacterContextValue: CharacterContextObj | undefined = useMemo(
    () =>
      character && {
        character,
      },
    [character]
  )

  const [chartData, setChartDataState] = useState<ChartData | undefined>(
    chartDataAll[teamCharId]
  )
  const [graphBuilds, setGraphBuildState] = useState<
    GeneratedBuild[] | undefined
  >(graphBuildAll[teamCharId])
  useEffect(() => {
    setChartDataState(chartDataAll[teamCharId])
    setGraphBuildState(graphBuildAll[teamCharId])
  }, [teamCharId, setChartDataState, setGraphBuildState])

  const graphContextValue: GraphContextObj | undefined = useMemo(() => {
    return {
      chartData,
      setChartData: (data) => {
        if (data) chartDataAll[teamCharId] = data
        setChartDataState(data)
      },
      graphBuilds,
      setGraphBuilds: (data) => {
        if (data) graphBuildAll[teamCharId] = data
        setGraphBuildState(data)
      },
    }
  }, [
    teamCharId,
    chartData,
    graphBuilds,
    setChartDataState,
    setGraphBuildState,
  ])
  const buildTc = useBuildTc(loadoutDatum.buildTcId)!
  const setBuildTc = useCallback(
    (data: SetBuildTcAction) => {
      database.buildTcs.set(loadoutDatum.buildTcId, data)
    },
    [loadoutDatum.buildTcId, database]
  )
  const buildTCContextObj = useMemo(
    () =>
      ({
        buildTc: loadoutDatum.buildType === 'tc' ? buildTc : undefined,
        setBuildTc,
      }) as BuildTcContexObj,
    [buildTc, loadoutDatum.buildType, setBuildTc]
  )
  if (!CharacterContextValue) return fallback
  return (
    <CharacterContext.Provider value={CharacterContextValue}>
      <BuildTcContext.Provider value={buildTCContextObj}>
        <GraphContext.Provider value={graphContextValue}>
          <FormulaDataWrapper>
            <OptTargetWrapper>
              <RotationTargetProvider>
                <GearRatingProvider teamId={teamId} characterKey={characterKey}>
                  <Routes>
                    <Route path=":characterKey">
                      <Route path="*" index element={<Content tab={tab} />} />
                    </Route>
                  </Routes>
                </GearRatingProvider>
              </RotationTargetProvider>
            </OptTargetWrapper>
          </FormulaDataWrapper>
        </GraphContext.Provider>
      </BuildTcContext.Provider>
    </CharacterContext.Provider>
  )
}
