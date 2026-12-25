import { objKeyMap } from '@genshin-optimizer/common/util'
import type { SimGear } from '@genshin-optimizer/engine/sim'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import {
  teamOptMembers,
  teamOptWeaponCandidates,
} from '@genshin-optimizer/engine/team'
import type {
  ArtifactSlotKey,
  CharacterKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedArtifact,
  OptConfig,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import { wearableSets } from './setRules'
import type { TeamOptBuilds, TeamOptSetPair } from './solveTypes'

/**
 * The artifacts a member may use: the team's settings and the member's own optimizer filters
 * (main stats, excluded artifacts), without the ones `taken` by other members.
 */
export function teamOptPool(
  arts: readonly ICachedArtifact[],
  member: TeamOptMember,
  optConfig: OptConfig,
  teamOpt: TeamOpt,
  teamLocations: ReadonlySet<string>,
  taken: ReadonlySet<string>
): ICachedArtifact[] {
  // (characters outside the team whose artifacts are not taken)
  const notFrom = new Set<string>(teamOpt.excludedLocations ?? [])
  const excluded = new Set(teamOpt.excludedArtsOff ? [] : teamOpt.excludedArts)
  if (!teamOpt.excludedArtsOff && !teamOpt.useExcludedArts)
    for (const id of optConfig.artExclusion) excluded.add(id)
  return arts.filter((art) => {
    if (taken.has(art.id)) return false
    if (art.level < teamOpt.levelLow || art.level > teamOpt.levelHigh)
      return false
    const mainStats = (
      optConfig.mainStatKeys as Partial<Record<ArtifactSlotKey, string[]>>
    )[art.slotKey]
    if (mainStats?.length && !mainStats.includes(art.mainStatKey)) return false
    if (excluded.has(art.id)) return false
    if (
      art.location &&
      art.location !== member.location &&
      !teamLocations.has(art.location) &&
      (!teamOpt.useOtherChars || notFrom.has(art.location))
    )
      return false
    return true
  })
}

/**
 * The members' sim gear for a run's play of the rotation: with, for each member it optimizes, the
 * sets its pool can wear four of (or two, for a 2-piece effect with a switch) within its set rules,
 * and the weapons it may take when weapons are optimized, as candidates (`SimGear.candidates`).
 * Their effects are then timed by the rotation for every build tried, as on the KQM tab, instead of
 * following the member's switches.
 */
export function teamOptRunGear(
  database: ArtCharDatabase,
  teamId: string,
  teamOpt: TeamOpt,
  gear: Partial<Record<CharacterKey, SimGear>>
): Partial<Record<CharacterKey, SimGear>> {
  const members = teamOptMembers(database, teamId)
  const teamLocations = new Set(members.map((m) => m.location as string))
  const arts = database.arts.values
  const next = { ...gear }
  for (const member of members) {
    const ck = member.characterKey
    const optConfig = database.optConfigs.get(member.teamChar.optConfigId)
    if (member.isTc || teamOpt.keep.includes(ck) || !optConfig) continue
    const sets = wearableSets(
      teamOptPool(arts, member, optConfig, teamOpt, teamLocations, new Set()),
      optConfig.artSetExclusion,
      true
    )
    const weapons = teamOpt.optimizeWeapons
      ? [
          ...new Set(
            teamOptWeaponCandidates(
              database,
              member,
              member.weaponId,
              teamOpt,
              teamLocations,
              new Set()
            ).map((w) => w.key)
          ),
        ]
      : []
    next[ck] = { ...gear[ck], candidates: { sets, weapons } }
  }
  return next
}

export const bySlot = (
  database: ArtCharDatabase,
  artifactIds: readonly string[]
): Record<ArtifactSlotKey, string | undefined> =>
  objKeyMap(allArtifactSlotKeys, (slotKey) =>
    artifactIds.find((id) => database.arts.get(id)?.slotKey === slotKey)
  )

/** A build from the piece in each slot (by its place among the slots) */
export const bySlotOf = (idAt: (slot: number) => string) =>
  objKeyMap(allArtifactSlotKeys, (_, slot) => idAt(slot))

/** How many builds `arts` make (one piece per slot that has any) */
export const buildsOf = (arts: readonly ICachedArtifact[]) => {
  const perSlot = new Map<string, number>()
  for (const art of arts)
    perSlot.set(art.slotKey, (perSlot.get(art.slotKey) ?? 0) + 1)
  return [...perSlot.values()].reduce((a, b) => a * b, 1)
}

/** A better build must beat the current one by more than this (relative) */
export const MIN_GAIN = 1e-6

export const beatOf = (floor: number) =>
  Number.isFinite(floor)
    ? floor + Math.abs(floor) * MIN_GAIN
    : Number.NEGATIVE_INFINITY

/** The team's builds and weapons, at some point of the search */
export interface TeamState {
  builds: TeamOptBuilds
  weaponIds: Partial<Record<CharacterKey, string>>
  lockedPairs?: Partial<Record<CharacterKey, TeamOptSetPair>>
}

/** The builds and weapons a run's play reads the team's stats with (a round's, a result's) */
export type TeamGearContext = Pick<TeamState, 'builds' | 'weaponIds'>

export const copyState = ({
  builds,
  weaponIds,
  lockedPairs,
}: TeamState): TeamState => ({
  builds: Object.fromEntries(
    Object.entries(builds).map(([key, build]) => [key, { ...build }])
  ) as TeamOptBuilds,
  weaponIds: { ...weaponIds },
  lockedPairs,
})
