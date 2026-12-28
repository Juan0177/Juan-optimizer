// juanlab: find the best teams, the main's useful rolls as the roll selector offers them

import { objKeyMap } from '@genshin-optimizer/common/util'
import {
  kqmBuildWorkers,
  optimizeTeamKqm,
  releaseKqmBuilders,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedArtifact,
  TeamEnemy,
} from '@genshin-optimizer/gi/db'
import { releaseKqmWorkers } from '@genshin-optimizer/gi/solver'
import type { i18n } from 'i18next'
import type { GameMode } from '../../Enemy/gameMode'
import type { SearchSetting } from './candidateTeam'
import { prepareTeam, searchSnapshot, tabTeamOpt } from './candidateTeam'
import { memberConstellation, memberSource } from './memberSource'
import type { ChosenRotation } from './rotationFor'
import {
  constellationsAbove,
  openRotation,
  rotationFor,
  rotationsOfMain,
} from './rotationFor'
import type { RotationLibrary } from './rotationLibrary'
import type { MainRolls } from './usefulRolls'
import { mainUsefulRolls, tcSubstats, usefulSubstats } from './usefulRolls'

/** How many of the main's own rotations are tried for one that gives it damage */
const ROTATIONS_TRIED = 3

/** What the main's rolls do in a rotation: the substats that count, the ER it has and needs */
interface MainUse {
  useful: ReturnType<typeof usefulSubstats>
  recharge?: { value: number; required: number }
}

/** The team played once, everyone as they are: what the main's rolls do there */
async function playedUse(
  setting: SearchSetting,
  main: CharacterKey,
  members: readonly CharacterKey[],
  rotation: Pick<ChosenRotation, 'kind' | 'text' | 'opener'>
): Promise<MainUse | undefined> {
  const { work, gender } = setting
  let player: { close: () => void } | undefined
  try {
    const team = await prepareTeam(setting, members, rotation, true)
    if (typeof team === 'string') return undefined
    const { teamId, teamOpt, own } = team
    const opened = team.player('estimate')
    player = opened
    const result = await optimizeTeamKqm({
      builders: kqmBuildWorkers,
      database: work,
      teamId,
      gender,
      teamOpt,
      own,
      replay: opened.replay,
      skipRankings: true,
    })
    if (!result) return undefined
    const attacks = result.played?.attacks ?? {}
    const energy = result.energyRecharge[main]
    return {
      // (all the attacks played, its rules for gear effects too: none stored, which would cut them)
      useful: usefulSubstats(
        work,
        teamId,
        gender,
        { ...teamOpt, attacks },
        main
      ),
      recharge: energy && { value: energy.value, required: energy.minimum },
    }
  } catch (e) {
    // (a rotation that cannot be played tells nothing: another may)
    console.error(e)
    return undefined
  } finally {
    player?.close()
  }
}

/** The main's best rotations of any team, those fit for its constellations first */
function* bestRotations(
  { snapshot, openTeamId, gender, i18n }: SearchSetting,
  main: CharacterKey,
  library: RotationLibrary
) {
  const args = {
    database: snapshot,
    openTeamId,
    main,
    library,
    names: { gender, i18n },
  }
  const known = new Map<CharacterKey, number>()
  const consOf = (k: CharacterKey) => {
    const c = known.get(k) ?? memberConstellation(snapshot, k, openTeamId)
    known.set(k, c)
    return c
  }
  const own = (members: readonly CharacterKey[]) =>
    Object.fromEntries(members.map((k) => [k, consOf(k)]))
  const above = (r: ReturnType<typeof rotationsOfMain>[number]) =>
    constellationsAbove(r.constellations, r.members, own(r.members))
  const rotations = rotationsOfMain(args)
    .filter((r) => r.kind !== 'written')
    .sort((a, b) => above(a) - above(b) || (b.dps ?? 0) - (a.dps ?? 0))
  for (const { members: all } of rotations.slice(0, ROTATIONS_TRIED)) {
    const members = [main, ...all.filter((k) => k !== main)]
    const rotation = rotationFor({
      ...args,
      members,
      constellations: own(members),
    })
    if (rotation) yield { members, rotation }
  }
}

/**
 * The main's useful rolls for a search opened from this team and tab, on the build of its own (real,
 * or a TC one saved) the search gives it (`memberSource`): what counts by its damage in the open team's rotation, Energy
 * Recharge up to what it needs there; where the open team tells nothing, by the main's best
 * rotation. Undefined when it has no complete build, or no rotation gives it damage: the selector
 * then has no "as the main" to offer.
 */
export async function searchMainRolls({
  database,
  openTeamId,
  kqmTab,
  main,
  library,
  enemy,
  gameMode,
  gender,
  i18n,
}: {
  database: ArtCharDatabase
  openTeamId: string
  /** Opened from KQM Theorycrafting, else from Team optimize */
  kqmTab: boolean
  main: CharacterKey
  library: RotationLibrary
  /** The enemy the rotations are played against, over the open tab's (as a search's `enemy`) */
  enemy?: TeamEnemy
  /** And what their Energy is counted for (as a search's `gameMode`) */
  gameMode?: GameMode
  gender: GenderKey
  i18n: i18n
}): Promise<MainRolls | undefined> {
  const snapshot = searchSnapshot(database, openTeamId, kqmTab)
  const source = memberSource(snapshot, main, openTeamId)
  if (source.kind !== 'own') return undefined
  const { buildTcId } = source
  // (stat totals typed in hold no rolls to count)
  if (buildTcId && snapshot.buildTcs.get(buildTcId)?.directStats)
    return undefined
  // (a TC build's substats are the whole build's: on one piece)
  const arts = buildTcId
    ? [
        {
          slotKey: 'flower',
          mainStatKey: 'hp',
          rarity: 5,
          substats: tcSubstats(snapshot, buildTcId),
        } as unknown as ICachedArtifact,
      ]
    : source.artifactIds.map((id) => snapshot.arts.get(id))
  const artifacts = objKeyMap(allArtifactSlotKeys, (slot) =>
    arts.find((a) => a?.slotKey === slot)
  )
  const setting: SearchSetting = {
    snapshot,
    work: snapshot.clone() as ArtCharDatabase,
    openTeamId,
    kqmTab,
    standard: 'good',
    enemy,
    gameMode,
    gender,
    i18n,
  }
  const rolls = (use: MainUse | undefined) =>
    use?.useful && mainUsefulRolls(artifacts, use.useful, use.recharge)
  try {
    const members = teamOptMembers(snapshot, openTeamId).map(
      (m) => m.characterKey
    )
    if (members.includes(main)) {
      const open = openRotation(snapshot, openTeamId)
      const found = rolls(
        open
          ? await playedUse(setting, main, members, {
              ...open,
              kind: 'written',
            })
          : enteredUse(setting, main)
      )
      if (found) return found
    }
    for (const best of bestRotations(setting, main, library)) {
      const found = rolls(
        await playedUse(setting, main, best.members, best.rotation)
      )
      if (found) return found
    }
    return undefined
  } finally {
    releaseKqmBuilders(0)
    releaseKqmWorkers(0)
  }
}

/** With no rotation written: by the attacks entered on the open tab, no Energy Recharge known */
function enteredUse(
  { work, openTeamId, kqmTab, gender }: SearchSetting,
  main: CharacterKey
): MainUse {
  const teamOpt = tabTeamOpt(work, openTeamId, kqmTab)
  // (the build the search gives it: the gear worn where a TC build is chosen)
  const source = memberSource(work, main, openTeamId)
  if (source.kind === 'own')
    work.teams.set(openTeamId, (team) => {
      const datum = team.loadoutData.find(
        (d) => d && work.teamChars.get(d.teamCharId)?.key === main
      )
      if (datum && source.buildTcId) {
        datum.buildType = 'tc'
        datum.buildTcId = source.buildTcId
      } else if (datum?.buildType === 'tc') datum.buildType = 'equipped'
    })
  return { useful: usefulSubstats(work, openTeamId, gender, teamOpt, main) }
}
