import { section } from '@genshin-optimizer/common/react-util'
import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import type {
  TeamOptGearComparison,
  TeamOptResult,
} from '@genshin-optimizer/engine/optimizers/team'
import type { SimGear } from '@genshin-optimizer/engine/sim'
import type {
  FightApplications,
  TeamDataOverrides,
  TeamOptMember,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import type { CocoonEvaluations } from '@genshin-optimizer/gi/team-play'
import type { RunEnemy, TeamData } from '@genshin-optimizer/gi/ui'
import { Box } from '@mui/material'
import { startTransition, useRef } from 'react'
import type { TeamBuff } from './buffs'
import { DamageShare } from './DamageShare'
import { useFailureText } from './failureText'
import { KqmResults } from './KqmMode'
import { KqmTimeline } from './KqmTimeline'
import { VersionsButton } from './KqmVersionList'
import { isWornToLevel, useLeveling } from './leveling'
import {
  PickedTeamResults,
  type TeamPicked,
  type TeamPicking,
} from './PickedTeamResults'
import type { useResultSession } from './resultSession'
import { conditionsKey } from './rotationConditionsStore'
import { TeamOptInspector } from './TeamOptInspector'
import { TeamOptTopBuilds } from './TeamOptTopBuilds'
import { stepSurfaceSx, subsectionSx } from './ui'
import type { KqmDoneRun } from './useKqmRun'
import type { useTeamOptRefresh } from './useTeamOptRefresh'
import type { DoneRun } from './useTeamOptRun'

/** A result this new (ms) was just found: it is revealed (see `TeamOptResults`) */
const FRESH_MS = 4000

const isFresh = (savedAt: number | undefined) =>
  savedAt !== undefined && Date.now() - savedAt < FRESH_MS

/** A result appears once: a short fade and rise (none with reduced motion) */
const revealSx = {
  '@keyframes teamOptReveal': {
    from: { opacity: 0, transform: 'translateY(6px)' },
    to: { opacity: 1, transform: 'none' },
  },
  animation: 'teamOptReveal .22s cubic-bezier(.2,.7,.2,1)',
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
} as const

/** What a team without picks of its own goes back to */
export const NO_PICKS: TeamPicked = { picks: {} }

const showInvestments = (teamId: string) =>
  document
    .getElementById(`teamopt-invest-${teamId}`)
    ?.scrollIntoView({ behavior: 'smooth', block: 'start' })

/** Team optimize's result, below what it was run with: its builds, charts and timeline */
export const TeamResult = section(function TeamResult({
  teamId,
  members,
  memberKeys,
  teamData,
  found,
  shown,
  teamOpt,
  rotationTime,
  runTime,
  buffs,
  onField,
  gear,
  overrides,
  picked,
  onPicked,
  comparison,
  onCompare,
  inspected,
  onInspect,
  refresh,
  onRefresh,
  onResetRefresh,
  bonusCount,
  onShowBonuses,
  isGearChanged,
  isStale,
  notWorn,
  enemy,
  enemyNow,
  applications,
  cocoon,
  session,
  onRank,
  onStopRanking,
  onRunAgain,
  onDiscard,
}: {
  teamId: string
  members: TeamOptMember[]
  memberKeys: CharacterKey[]
  teamData: TeamData | undefined
  found: DoneRun
  /** Its result as the page shows it: with the picks, or its DPS worked out again */
  shown: TeamOptResult
  /** The settings `shown` is for, its attacks and rotation time among them */
  teamOpt: TeamOpt
  rotationTime: number
  /** The run's own rotation time */
  runTime: number
  buffs: TeamBuff[]
  onField?: CharacterKey
  /** The weapons and sets of the builds shown */
  gear?: Partial<Record<CharacterKey, SimGear>>
  overrides?: TeamDataOverrides
  /** Equipment picked by hand in a member's inspector, once the results settled on it */
  picked: TeamPicked
  onPicked: (picked: TeamPicked) => void
  /** Another gear comparison of the run's is shown */
  comparison?: TeamOptGearComparison
  onCompare: (comparison: TeamOptGearComparison | undefined) => void
  inspected?: CharacterKey
  onInspect: (characterKey: CharacterKey | undefined) => void
  /** Its DPS worked out again for the settings as they are now */
  refresh: ReturnType<typeof useTeamOptRefresh>['state']
  onRefresh?: () => void
  onResetRefresh: () => void
  /** The members' own bonus stats that count in it */
  bonusCount: number
  onShowBonuses: () => void
  isGearChanged: boolean
  isStale: boolean
  /** The team doesn't have its builds on */
  notWorn: boolean
  enemy?: RunEnemy
  /** The team's enemy now, when it is not the same */
  enemyNow?: RunEnemy
  applications?: FightApplications
  cocoon?: CocoonEvaluations
  session: ReturnType<typeof useResultSession>
  onRank: (run: DoneRun) => void
  onStopRanking: () => void
  onRunAgain: () => void
  onDiscard: () => void
}) {
  const failureText = useFailureText()
  const inspectorRef = useRef<HTMLDivElement>(null)
  const { result } = found
  const hasPicks = !!comparison || Object.keys(picked.picks).length > 0
  const isRankingLeft = !isStale && !result.rankingsComplete
  const database = useDatabase()
  const leveling = useLeveling(teamId, shown, teamOpt, overrides)
  const inspector = (picking: TeamPicking) =>
    inspected &&
    !comparison && (
      <Box ref={inspectorRef}>
        <TeamOptInspector
          key={inspected}
          characterKey={inspected}
          result={result}
          optionsRunning={!!found.optionsRunning}
          onRank={isStale ? undefined : () => onRank(found)}
          session={session}
          {...picking}
          rotationTime={runTime}
          preview={refresh?.result}
          weaponsChosen={!!found.teamOpt.optimizeWeapons}
        />
      </Box>
    )
  // (as the KQM tab: the best teams that change one member, and how the shown team's damage splits;
  // side by side where there is room)
  const supplement = (picking: TeamPicking) => (
    <Box
      sx={{
        ...subsectionSx,
        display: 'grid',
        columnGap: 3,
        rowGap: 4,
        alignItems: 'stretch',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 440px), 1fr))',
      }}
    >
      {(isRankingLeft && !!result.optimized.length) ||
      result.options ||
      result.gearComparisons?.length ? (
        <TeamOptTopBuilds
          key={found.savedAt ?? found.seconds}
          members={memberKeys}
          result={result}
          picks={picking.picks}
          shown={picking.view}
          optionsRunning={found.optionsRunning}
          comparison={comparison}
          rotationTime={runTime}
          ranking={
            isRankingLeft && result.optimized.length
              ? {
                  done: result.rankedMembers?.length ?? 0,
                  total: result.optimized.length,
                  running: !!found.optionsRunning,
                  error: found.optionsError && failureText(found.optionsError),
                  onStart: () => onRank(found),
                  onStop: onStopRanking,
                  // (the inspected member not ranked yet: its Equipment rankings offer the action)
                  onShowRankings:
                    inspected && !hasPicks && !result.options?.[inspected]
                      ? () =>
                          inspectorRef.current?.scrollIntoView({
                            behavior: window.matchMedia(
                              '(prefers-reduced-motion: reduce)'
                            ).matches
                              ? 'instant'
                              : 'smooth',
                            block: 'start',
                          })
                      : undefined,
                }
              : undefined
          }
          onPick={(characterKey, next, total) => {
            picking.total.set(total)
            picking.onPicks(
              characterKey && next ? { [characterKey]: next } : {}
            )
            startTransition(() => {
              onCompare(undefined)
              if (characterKey) onInspect(characterKey)
            })
          }}
          onCompare={(next) =>
            startTransition(() => {
              onPicked({ picks: {} })
              onCompare(next)
            })
          }
        />
      ) : null}
      <DamageShare
        members={memberKeys}
        evaluation={shown.after}
        attacks={teamOpt.attacks}
        teamData={teamData}
        rotationTime={rotationTime}
        conditionsKey={conditionsKey(teamId, 'team')}
      />
    </Box>
  )
  return (
    <Box id={`teamopt-results-${teamId}`} sx={revealSx}>
      <PickedTeamResults
        teamId={teamId}
        members={members}
        result={shown}
        fresh={isFresh(found.savedAt)}
        seconds={found.seconds}
        refreshDps={{
          applied: !!refresh?.result,
          running: !!refresh?.running,
          error: refresh?.error && failureText(refresh.error),
          onRefresh,
          onReset: onResetRefresh,
        }}
        characterBonuses={
          bonusCount ? { count: bonusCount, onShow: onShowBonuses } : undefined
        }
        runTeamOpt={teamOpt}
        leveling={leveling}
        isCurrentLeveled={isWornToLevel(database, teamId, teamOpt)}
        rotationTime={rotationTime}
        buffs={buffs}
        onField={onField}
        gear={gear}
        selected={inspected}
        onSelect={onInspect}
        onResetPicks={() => {
          onPicked({ picks: {} })
          onCompare(undefined)
        }}
        page={picked}
        onPage={onPicked}
        run={result}
        runTime={runTime}
        compared={!!comparison}
        inspector={inspector}
        supplement={supplement}
        onDiscard={onDiscard}
        teamData={teamData}
        stale={isGearChanged ? 'gear' : isStale}
        notWorn={notWorn}
        enemy={enemy}
        enemyNow={enemyNow}
        applications={applications}
        cocoon={cocoon}
        onRunAgain={onRunAgain}
        onCompareInvestments={() => showInvestments(teamId)}
        timeline={
          <KqmTimeline
            teamId={teamId}
            members={members}
            teamData={teamData}
            gear={gear}
            kqmBuffs={buffs}
            kqmAttacks={teamOpt.attacks}
            kqmDamage={shown.after.attacks}
            overrides={overrides}
            onField={onField}
            mainStatAssumptionLevel={teamOpt.assumeMaxMain ? 20 : 0}
          />
        }
      />
    </Box>
  )
})

/** The KQM tab's builds, a run's early ones too, with the timeline of the rotation they play */
export const KqmRunResults = section(function KqmRunResults({
  teamId,
  members,
  teamData,
  found,
  shown,
  attacks,
  overrides,
  erNeed,
  buffs,
  teamOpt,
  onField,
  rotationTime,
  isRunning,
  isKqmRunning,
  isImproving,
  isStale,
  enemyNow,
  applications,
  onView,
  onDiscard,
  onShareConstellations,
}: {
  teamId: string
  members: TeamOptMember[]
  teamData: TeamData | undefined
  found: KqmDoneRun
  /** Its builds, or with other equipment picked in them */
  shown?: KqmResult
  attacks?: TeamOpt['attacks']
  overrides?: TeamDataOverrides
  erNeed?: Partial<Record<CharacterKey, number>>
  buffs?: TeamBuff[]
  /** The tab's settings now */
  teamOpt: TeamOpt
  onField?: CharacterKey
  /** The tab's rotation time now */
  rotationTime: number
  /** Either tab runs */
  isRunning: boolean
  isKqmRunning: boolean
  /** Its run is still looking for better builds */
  isImproving: boolean
  isStale: boolean
  enemyNow?: RunEnemy
  applications?: FightApplications
  onView: (view: KqmResult | undefined) => void
  onDiscard: () => void
  onShareConstellations: () => void
}) {
  const settings = found.runTeamOpt ?? found.teamOpt
  return (
    <Box sx={{ ...revealSx, ...stepSurfaceSx(), p: 0 }}>
      <KqmResults
        onShareConstellations={onShareConstellations}
        teamId={teamId}
        running={isRunning}
        improving={isImproving}
        fresh={isImproving || isFresh(found.savedAt)}
        runSettings={settings}
        setup={found.teamOpt}
        rotation={found.rotation}
        stalls={found.stalls}
        members={members}
        result={found.result}
        seconds={found.seconds}
        // (the run's: the written rotation at the KQM constellations takes its own time)
        rotationTime={settings.rotationTime ?? rotationTime}
        stale={isStale}
        now={teamOpt}
        enemy={found.enemy}
        enemyNow={enemyNow}
        applications={applications}
        onView={onView}
        teamData={teamData}
        timeline={
          isKqmRunning ? undefined : (
            <KqmTimeline
              teamId={teamId}
              members={members}
              teamData={teamData}
              kqm={teamOpt.kqm ?? defaultTeamOptKqm}
              kqmBuilds={shown?.builds}
              kqmBuffs={buffs}
              kqmAttacks={attacks}
              kqmDamage={shown?.after.attacks}
              overrides={overrides}
              onField={onField}
              mainStatAssumptionLevel={teamOpt.assumeMaxMain ? 20 : 0}
              erNeed={erNeed}
            />
          )
        }
        onDiscard={onDiscard}
        onCompareInvestments={() => showInvestments(teamId)}
        actions={<VersionsButton teamId={teamId} compare />}
      />
    </Box>
  )
})
