// juanlab: find the best teams, real builds made of the user's free pieces, for owned characters without one
import type {
  TeamOptResult,
  TeamOptRunJob,
} from '@genshin-optimizer/engine/optimizers/team'
import {
  initStatus,
  runTeamOpt,
  startTeamOptWorker,
  TeamOptCancelled,
  TeamOptRequirementsUnmet,
  TeamOptSlotsUnfilled,
  TeamOptWorkerUnavailable,
} from '@genshin-optimizer/engine/optimizers/team'
import type { RotationTimingSettings } from '@genshin-optimizer/engine/sim'
import { parseFrameData, teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { memberNamesOf } from '../memberNames'
import { frameDataKey, readStored } from '../rotationStore'
import type { SearchSetting } from './candidateTeam'

/** A build of the user's pieces, by their ids */
export interface FreeBuild {
  weaponId: string
  artifactIds: string[]
}

/** A team's builds are the best found in this time, seconds: few take longer (measured: 3 to 12) */
const LIMIT_SECONDS = 40

/** Weapons under this level are not offered: they would have to be levelled first */
const MIN_WEAPON_LEVEL = 70

/**
 * What a member may be given: the pieces no one wears, and those of the members to build. `taken`
 * (ids): what another team uses
 */
export function freePieces(
  database: ArtCharDatabase,
  members: readonly CharacterKey[],
  taken: ReadonlySet<string> = new Set()
) {
  // (the Travelers wear the same)
  const theirs = new Set<string>(members.map(charKeyToLocCharKey))
  const isFree = ({ id, location }: { id: string; location: string }) =>
    !taken.has(id) && (!location || theirs.has(location))
  return {
    arts: database.arts.values.filter(isFree),
    weapons: database.weapons.values.filter(isFree),
  }
}

/** Team optimize's settings for the run: the others kept, the free pieces alone */
function runSettings(
  { snapshot, taken }: Pick<SearchSetting, 'snapshot' | 'taken'>,
  teamOpt: TeamOpt,
  members: readonly CharacterKey[],
  free: readonly CharacterKey[]
): TeamOpt {
  const { arts, weapons } = freePieces(snapshot, free, taken)
  const artIds = new Set(arts.map((a) => a.id))
  const usable = new Set(
    weapons.filter((w) => w.level >= MIN_WEAPON_LEVEL).map((w) => w.id)
  )
  return {
    ...initTeamOpt(),
    keep: members.filter((k) => !free.includes(k)),
    levelLow: 0,
    levelHigh: 20,
    useExcludedArts: true,
    excludedArts: [
      ...(teamOpt.excludedArtsOff ? [] : teamOpt.excludedArts),
      ...snapshot.arts.keys.filter((id) => !artIds.has(id)),
    ],
    optimizeWeapons: true,
    excludedWeapons: snapshot.weapons.keys.filter((id) => !usable.has(id)),
    includedWeapons: [...usable],
    onField: teamOpt.onField,
    bonusStats: teamOpt.bonusStats,
    extraBuffsOff: teamOpt.extraBuffsOff,
    energySource: 'calculator',
    energyCalculator: teamOpt.kqm?.energyCalculator,
  }
}

/**
 * One run of Team optimize: on its worker, on the page where there is none. Stopped at the time limit,
 * with the best builds found by then
 */
async function found(
  database: ArtCharDatabase,
  job: TeamOptRunJob,
  isCancelled: () => boolean
): Promise<TeamOptResult | undefined> {
  let result: TeamOptResult | undefined
  const until = performance.now() + LIMIT_SECONDS * 1000
  const isOver = () => isCancelled() || performance.now() > until
  const updates = {
    onResult: (r: TeamOptResult) => {
      result = r
    },
    onOptions: () => {},
  }
  try {
    const worker = startTeamOptWorker(database, job, {
      ...updates,
      onProgress: () => {},
    })
    const poll = setInterval(() => isOver() && worker.stop(), 100)
    try {
      await worker.done
    } catch (e) {
      if (!(e instanceof TeamOptCancelled)) throw e
    } finally {
      clearInterval(poll)
    }
  } catch (e) {
    if (!(e instanceof TeamOptWorkerUnavailable)) throw e
    let stop: (() => void) | undefined
    const poll = setInterval(() => isOver() && stop?.(), 100)
    try {
      await runTeamOpt(database, job, initStatus(), updates, isOver, (next) => {
        stop = next
      })
    } catch (e) {
      if (!(e instanceof TeamOptCancelled)) throw e
    } finally {
      clearInterval(poll)
    }
  }
  return result
}

/**
 * The best builds of the `free` members together, of the pieces no one wears, for the team's damage in
 * this rotation, the others as they are. With Energy Recharge out of reach, those without that
 * requirement (the team is then marked short of it). Undefined: a slot or a weapon nothing fills
 */
export async function freeBuilds(
  setting: SearchSetting,
  { teamId, teamOpt }: { teamId: string; teamOpt: TeamOpt },
  free: readonly CharacterKey[],
  rotation: { text: string; opener: string; timing: RotationTimingSettings },
  isCancelled: () => boolean = () => false
): Promise<Partial<Record<CharacterKey, FreeBuild>> | undefined> {
  const { work, snapshot, gender, i18n } = setting
  const members = teamOptMembers(work, teamId)
  const settings = runSettings(
    setting,
    teamOpt,
    members.map((m) => m.characterKey),
    free
  )
  const run = (teamOpt: TeamOpt) =>
    found(
      work,
      {
        teamId,
        gender,
        teamOpt,
        rotation: {
          ...rotation,
          frameData: parseFrameData(readStored(snapshot, frameDataKey)),
          names: memberNamesOf(members, i18n, gender),
        },
        ranking: false,
        maxWorkers: Math.max(1, (navigator.hardwareConcurrency || 4) - 1),
        lowImpact: false,
      },
      isCancelled
    )
  let result: TeamOptResult | undefined
  try {
    result = await run(settings).catch((e) => {
      if (!(e instanceof TeamOptRequirementsUnmet)) throw e
      return run({
        ...settings,
        energySource: undefined,
        energyCalculator: undefined,
      })
    })
  } catch (e) {
    if (e instanceof TeamOptSlotsUnfilled) return undefined
    throw e
  }
  if (isCancelled()) throw new TeamOptCancelled()
  const builds: Partial<Record<CharacterKey, FreeBuild>> = {}
  for (const k of free) {
    const pieces = result?.builds[k]
    const artifactIds = allArtifactSlotKeys.flatMap(
      (slot) => pieces?.[slot] ?? []
    )
    const weaponId =
      result?.weapons[k] ??
      members.find((m) => m.characterKey === k)?.weaponId ??
      ''
    if (artifactIds.length !== allArtifactSlotKeys.length || !weaponId)
      return undefined
    builds[k] = { weaponId, artifactIds }
  }
  return builds
}
