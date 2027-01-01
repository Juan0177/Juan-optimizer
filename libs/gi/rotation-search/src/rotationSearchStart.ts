import { deviceMemoryGb } from '@genshin-optimizer/common/util'
import type { FightEnemy, FightTeam } from '@genshin-optimizer/engine/fight'
import {
  kqmBuildThreads,
  kqmBuildThreadsAuto,
  kqmRunner,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  climbThread,
  fightObjective,
  fightStart,
  rotationSearchPool,
} from '@genshin-optimizer/engine/optimizers/rotation'
import { firstRotations } from '@genshin-optimizer/engine/sim'
import type { BonusStats, RunAttackState } from '@genshin-optimizer/engine/team'
import { tabStartsWithoutEnergy } from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import { handSetCadences } from './rotationEnergy'
import type { RotationSearchRun } from './rotationSearchRun'
import { runRotationSearch } from './rotationSearchRun'
import type { RotationSearchBase, TabRotation } from './rotationSearchSource'
import { kqmBuilds, teamBuilds } from './rotationSearchSource'
import { yieldToPage } from './yieldToPage'

/** The fight against the tab's enemy shown: what a search scores rotations' clear times with */
export interface SearchFight {
  enemy: FightEnemy
  team: FightTeam
}

/** How long a fight lasts where the tab's ER calculator doesn't say (s), as it starts out */
const FIGHT_SECONDS = 90

/** Cores and memory (GB, as the browser rounds it) it takes to do two things at once */
const BOTH_CORES = 6
const BOTH_MEMORY = 8
/** The threads Team optimize's builds are found with beside a search's plays, at least */
const TEAM_THREADS = 4

/**
 * The settings a tab's builds are found with: a KQM tab that never chose has Automatic ER, which
 * a rotation used there turns on (`kqmEnergyUpdate`)
 */
export const searchSettings = (
  tab: RotationSearchBase['tab'],
  teamOpt: TeamOpt
): TeamOpt =>
  tab === 'kqm' && !teamOpt.kqm?.energySource
    ? {
        ...teamOpt,
        kqm: {
          ...(teamOpt.kqm ?? defaultTeamOptKqm),
          energySource: 'calculator',
        },
      }
    : teamOpt

/** The Burst cadences a tab's rotations are played with whatever they write, set by hand */
export function fixedBursts(tab: RotationSearchBase['tab'], teamOpt: TeamOpt) {
  const own = tab === 'kqm' ? teamOpt.kqm : teamOpt
  return own?.energySource === 'manual'
    ? undefined
    : handSetCadences(own?.energyCalculator)
}

/**
 * How a search's threads are shared while builds are found: the KQM run's few have their own cores,
 * Team optimize's take what `plays` leaves; where there is not room for both, nothing is played
 * meanwhile
 */
export function sharedThreads(
  tab: RotationSearchBase['tab'],
  plays: number,
  most: number
) {
  const { hardwareConcurrency: cores = 4 } = globalThis.navigator ?? {}
  const memory = deviceMemoryGb() ?? BOTH_MEMORY
  const free = Math.max(1, cores - 1)
  if (cores < BOTH_CORES || memory < BOTH_MEMORY)
    return { beside: { threads: 0, letGo: true }, builds: Math.min(most, free) }
  const builds =
    tab === 'kqm'
      ? (kqmBuildThreads() ?? kqmBuildThreadsAuto())
      : Math.min(most, Math.max(TEAM_THREADS, free - plays))
  return {
    beside: { threads: Math.max(1, Math.min(plays, free - builds)) },
    builds,
  }
}

/** A search for one tab of a team, as it is set there */
export interface RotationSearchStart
  extends Pick<
    RotationSearchRun,
    | 'names'
    | 'main'
    | 'only'
    | 'longest'
    | 'asLongAsYours'
    | 'bursts'
    | 'source'
    | 'buildSeconds'
    | 'seconds'
    | 'isStopped'
    | 'isCancelled'
    | 'onStage'
    | 'onStarted'
    | 'onView'
    | 'onTried'
  > {
  database: ArtCharDatabase
  gender: GenderKey
  tab: RotationSearchBase['tab']
  teamId: string
  /** The settings the builds are found with (`searchSettings`) */
  teamOpt: TeamOpt
  /** The rotation written; empty: none is */
  text: string
  /** Its first rotation is counted */
  counted: boolean
  /** How the tab plays a rotation, with the first rotation written */
  saved: TabRotation
  /** The most threads Team optimize's builds may take */
  maxWorkers?: number
  /** What a run adds now: the states every attack gets, and the bonus stats builds are ranked with */
  attackStates?: () => readonly RunAttackState[] | undefined
  rankingBonusStats?: () =>
    | Partial<Record<CharacterKey, BonusStats>>
    | undefined
  /** Rotations are ranked by their clear time against it */
  fight?: SearchFight
}

/** Runs a rotation search: its threads and players are made for it, and let go when it ends */
export async function startRotationSearch({
  database,
  gender,
  tab,
  teamId,
  names,
  teamOpt,
  text,
  counted,
  saved,
  maxWorkers = Number.POSITIVE_INFINITY,
  attackStates = () => undefined,
  rankingBonusStats = () => undefined,
  fight,
  ...search
}: RotationSearchStart) {
  const pool = rotationSearchPool(database)
  const thread = climbThread()
  const { beside, builds } = sharedThreads(tab, pool.threads(), maxWorkers)
  const runner = tab === 'kqm' ? kqmRunner(database, !beside.letGo) : undefined
  const args = {
    database,
    gender,
    teamId,
    names,
    teamOpt,
    saved,
    attackStates,
  }
  const calculator = runner
    ? teamOpt.kqm?.energyCalculator
    : teamOpt.energyCalculator
  try {
    return await runRotationSearch({
      ...search,
      pool,
      thread,
      names,
      written: text.trim()
        ? { text, opener: { text: saved.opener.trim(), counted } }
        : undefined,
      start: fightStart(
        saved.timing,
        tabStartsWithoutEnergy(database, teamId, !!runner, teamOpt)
      ),
      fightSeconds: calculator?.clearTime ?? FIGHT_SECONDS,
      findBuilds: runner
        ? kqmBuilds({ ...args, runner })
        : teamBuilds({
            ...args,
            rankingBonusStats,
            maxWorkers: { alone: maxWorkers, beside: builds },
          }),
      beside,
      fight:
        fight &&
        fightObjective(
          fight.enemy,
          fight.team,
          firstRotations(saved.timing) !== undefined
        ),
      pause: yieldToPage,
    })
  } finally {
    pool.release()
    thread.release()
    runner?.release()
  }
}
