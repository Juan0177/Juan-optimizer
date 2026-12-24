import { ImgIcon } from '@genshin-optimizer/common/ui'
import { isDev, objMap, toPercent } from '@genshin-optimizer/common/util'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { BuildTc, TeamRotationScope } from '@genshin-optimizer/gi/db'
import { teamRotationScope } from '@genshin-optimizer/gi/db'
import {
  TeamCharacterContext,
  useDatabase,
  useDBMeta,
  useOptConfig,
} from '@genshin-optimizer/gi/db-ui'
import type { TCWorkerResult } from '@genshin-optimizer/gi/solver-tc'
import {
  getMinSubAndOtherRolls,
  TCWorker,
} from '@genshin-optimizer/gi/solver-tc'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import {
  getTeamDataCalc,
  optimizeNodesForScaling,
  showUndoToast,
} from '@genshin-optimizer/gi/ui'
import { getSubstatValue } from '@genshin-optimizer/gi/util'
import {
  getBuildTcArtifactData,
  getBuildTcWeaponData,
  prod,
} from '@genshin-optimizer/gi/wr'
import { Box, Button, useMediaQuery } from '@mui/material'
import { useCallback, useContext, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BuildTcContext } from '../../../BuildTcContext'
import { DirectStatsButton } from '../../../TeamOptimize/DirectStatsButton'
import { Beside } from '../../Beside'
import { MemberStats, StatsPanel } from '../../MemberStats'
import { useRotationTarget } from '../../RotationTarget'
import {
  buildTcDynValues,
  onTopOf,
  rotationRequirements,
} from '../../rotationTargetNodes'
import OptimizationTargetSelector from '../TabOptimize/Components/OptimizationTargetSelector'
import StatFilterCard from '../TabOptimize/Components/StatFilterCard'
import { SubstatValueCard } from '../TabUpgradeOpt/SubstatValueCard'
import { ArtifactMainStatAndSetEditor } from './ArtifactMainStatAndSetEditor'
import { ArtifactSubCard } from './ArtifactSubCard'
import { DistributeCard } from './DistributeCard'
import GcsimButton from './GcsimButton'
import kqmIcon from './kqm.png'
import { initialSolveStatus } from './solveStatus'
import { TcHeader } from './TcHeader'
import { tcRollCapacity, tcRollsUsed } from './tcRolls'
import { WeaponEditorCard } from './WeaponEditorCard'

export default function TabTheorycraft() {
  const { buildTc } = useContext(BuildTcContext)
  return buildTc.directStats ? <DirectStatsOverview /> : <ArtifactTheorycraft />
}

/** A build of typed stat totals: nothing to edit piece by piece, so the overview without gear */
function DirectStatsOverview() {
  const { t } = useTranslation('page_character')
  const database = useDatabase()
  const { teamId, teamCharId } = useContext(TeamCharacterContext)
  const members = teamOptMembers(database, teamId).filter(
    (member) => member.teamCharId === teamCharId
  )
  return (
    <MemberStats>
      <TcHeader
        note={t(
          'tabTheorycraft.directStatsWhatIf',
          'Stat totals typed in or read from Enka: nothing gets equipped.'
        )}
        tools={<DirectStatsButton teamId={teamId} members={members} />}
      />
    </MemberStats>
  )
}

/** The editors' column on a wide screen: beside the stats, so an edit shows at once */
const EDITORS_WIDTH = 468
const columnSx = {
  display: 'flex',
  flexDirection: 'column',
  gap: 1.5,
} as const

function ArtifactTheorycraft() {
  const { t } = useTranslation('page_character')
  const database = useDatabase()
  const { gender } = useDBMeta()
  const {
    teamId,
    teamCharId,
    teamChar: { key: characterKey, optConfigId },
  } = useContext(TeamCharacterContext)
  const { buildTc, setBuildTc } = useContext(BuildTcContext)
  const optConfig = useOptConfig(optConfigId)!
  const { optimizationTarget, statFilters } = optConfig
  // the team's rotation as the target: Team optimize's formulas for this member
  const rotation = useRotationTarget()
  const rotationScope = teamRotationScope(optimizationTarget)

  const wide = useMediaQuery('(min-width: 1800px)')

  const setOptimizationTarget = useCallback(
    (optimizationTarget: string[]) => {
      database.optConfigs.set(optConfigId, { optimizationTarget })
    },
    [database, optConfigId]
  )

  const distributedSubstats = buildTc.optimization.distributedSubstats
  const setDistributedSubstats = useCallback(
    (distributedSubstats: BuildTc['optimization']['distributedSubstats']) => {
      setBuildTc((data_) => {
        data_.optimization.distributedSubstats = distributedSubstats
      })
    },
    [setBuildTc]
  )
  const workerRef = useRef<Worker | null>(null)
  if (workerRef.current === null) workerRef.current = TCWorker()

  const [status, setStatus] = useState(initialSolveStatus)
  const solving = status.type === 'active'
  // the last run found no distribution that meets the stat filters (the substats are kept)
  const [noDistribution, setNoDistribution] = useState(false)

  const terminateWorker = useCallback(() => {
    workerRef.current?.terminate()
    workerRef.current = null
    setStatus(initialSolveStatus())
    setNoDistribution(false)
  }, [workerRef])

  const { minSubLines, minOtherRolls } = useMemo(
    () => getMinSubAndOtherRolls(buildTc),
    [buildTc]
  )
  const maxTotalRolls = useMemo(() => tcRollCapacity(buildTc), [buildTc])
  const usedRolls = useMemo(() => tcRollsUsed(buildTc), [buildTc])

  /** The rotation's DPS and requirements with substats added on top of `buildTc` */
  const rotationOnTopOf = (scope: TeamRotationScope, buildTc: BuildTc) => {
    const target = rotation?.getTarget()
    if (!target) return {}
    const valueFilter = rotationRequirements(target)
    const nodes = onTopOf(
      [
        prod(1 / rotation!.rotationTime, target[scope]),
        ...target.constraints.map((c) => c.value),
      ],
      buildTcDynValues(buildTc)
    )
    return { nodes, valueFilter }
  }

  const optimizeSubstats = (apply: boolean) => {
    if (!workerRef.current) return
    /**
     * Recalculating teamdata and nodes because the ones in the UI are using deferred,
     * and can cause issue when people click buttons too fast or loiter in inputs
     */
    const tempTeamData = getTeamDataCalc(
      database,
      teamId,
      gender,
      teamCharId,
      0,
      getBuildTcArtifactData(buildTc),
      getBuildTcWeaponData(buildTc)
    )
    if (!tempTeamData) return
    const { nodes, valueFilter } = rotationScope
      ? rotationOnTopOf(rotationScope, buildTc)
      : optimizeNodesForScaling(
          tempTeamData,
          characterKey,
          optimizationTarget,
          statFilters
        )
    if (!nodes || !valueFilter) return
    workerRef.current.postMessage({ buildTc, nodes, valueFilter })
    setNoDistribution(false)
    setStatus((s) => ({
      ...s,
      type: 'active',
      startTime: performance.now(),
      finishTime: undefined,
    }))

    workerRef.current.onmessage = ({ data }: MessageEvent<TCWorkerResult>) => {
      const { resultType } = data
      switch (resultType) {
        case 'total':
          setStatus((s) => ({ ...s, total: data.total }))
          break
        case 'count':
          setStatus((s) => ({
            ...s,
            tested: data.tested,
            failed: data.failed,
          }))
          break
        case 'finalize': {
          const { found, maxBuffer, distributed, tested, failed, skipped } =
            data
          setStatus((s) => ({
            ...s,
            type: 'inactive',
            tested,
            failed,
            skipped,
            finishTime: performance.now(),
          }))
          setNoDistribution(!found)

          if (!apply) {
            console.log({
              found,
              maxBuffer,
              distributed,
              tested,
              failed,
              skipped,
            })
            break
          }
          // nothing meets the filters: the substats stay as they are
          if (!found) break

          undoable(
            t('tabTheorycraft.distributed', {
              defaultValue: '{{count}} rolls distributed',
              count: Math.round(distributed * 10) / 10,
            }),
            (buildTc) => {
              buildTc.artifact.substats.stats = objMap(
                buildTc.artifact.substats.stats,
                (v, k) => v + toPercent(maxBuffer![k] ?? 0, k)
              )
              buildTc.optimization.distributedSubstats =
                distributedSubstats - distributed
            }
          )

          break
        }
      }
    }
  }

  /** Changes the substats all at once; a toast has them back as they were */
  const undoable = (
    message: string,
    change: (buildTc: BuildTc) => void,
    detail?: string
  ) => {
    const { artifact, optimization } = structuredClone(buildTc)
    setBuildTc(change)
    showUndoToast({
      message,
      detail,
      undo: () =>
        setBuildTc((buildTc) => {
          buildTc.artifact.substats = artifact.substats
          buildTc.optimization = optimization
        }),
    })
  }

  const kqms = () => {
    const { rarity } = buildTc.artifact.substats
    const free = rarity === 5 ? 20 : rarity === 4 ? 10 : 5
    undoable(
      t('tabTheorycraft.kqmsDone', 'Substats set to the KQM Standards'),
      ({ artifact: { slots, substats }, optimization }) => {
        substats.type = 'mid'
        substats.stats = objMap(
          substats.stats,
          (_, statKey) => 2 * getSubstatValue(statKey, rarity, 'mid')
        )
        optimization.distributedSubstats = free
        optimization.maxSubstats = objMap(
          optimization.maxSubstats,
          (_, statKey) => {
            const mains = Object.values(slots).filter(
              (slot) => slot.statKey === statKey
            ).length
            // 2 to begin with, and 2 on each piece without it as its main stat
            return 2 + (5 - mains) * 2
          }
        )
      },
      t('tabTheorycraft.kqmsLeft', {
        defaultValue: '2 rolls of each. Distribute places the other {{count}}.',
        count: free,
      })
    )
  }

  return (
    <Box sx={columnSx}>
      <TcHeader
        note={t(
          'tabTheorycraft.whatIf',
          'A what-if copy of a build: change anything, nothing gets equipped.'
        )}
        tools={
          <>
            <Button
              variant="outlined"
              color="inherit"
              startIcon={<ImgIcon src={kqmIcon} />}
              disabled={solving}
              onClick={kqms}
            >
              {t('tabTheorycraft.kqmsDialog.kqmsBtn')}
            </Button>
            <GcsimButton disabled={solving} />
          </>
        }
        disabled={solving}
      />
      <Box
        sx={{
          display: 'grid',
          gap: 1.5,
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            lg: `${EDITORS_WIDTH}px minmax(0, 1fr)`,
          },
          alignItems: 'start',
        }}
      >
        <Beside sx={columnSx}>
          <WeaponEditorCard disabled={solving} />
          <ArtifactMainStatAndSetEditor disabled={solving} />
          <ArtifactSubCard disabled={solving} maxTotalRolls={maxTotalRolls} />
          <DistributeCard
            target={
              <OptimizationTargetSelector
                disabled={solving}
                optimizationTarget={optimizationTarget}
                setTarget={setOptimizationTarget}
                // the first step: the main action until a target is picked
                buttonProps={{
                  fullWidth: true,
                  sx: optimizationTarget ? undefined : giCtaSx,
                }}
                targetSelectorModalProps={{
                  excludeSections: ['character', 'bonusStats', 'teamBuff'],
                  rotationTargets: true,
                }}
              />
            }
            distributedSubstats={distributedSubstats}
            setDistributedSubstats={setDistributedSubstats}
            maxTotalRolls={maxTotalRolls}
            usedRolls={usedRolls}
            hasTarget={!!optimizationTarget && !rotation?.issue}
            solving={solving}
            onDistribute={() => optimizeSubstats(true)}
            onCancel={terminateWorker}
            minSubLines={minSubLines}
            minOtherRolls={minOtherRolls}
            status={status}
            noDistribution={noDistribution}
          />
          <StatFilterCard disabled={solving} />
          <SubstatValueCard
            rarity={buildTc.artifact.substats.rarity}
            rollSize={buildTc.artifact.substats.type}
            pieces={buildTc.artifact.slots}
          />
          {isDev && (
            <Button
              onClick={() => optimizeSubstats(false)}
              disabled={!optimizationTarget || solving}
            >
              Log Optimized Substats
            </Button>
          )}
        </Beside>
        <Beside sx={columnSx}>
          <StatsPanel columns={wide ? 3 : { xs: 1, sm: 2 }} />
        </Beside>
      </Box>
    </Box>
  )
}
