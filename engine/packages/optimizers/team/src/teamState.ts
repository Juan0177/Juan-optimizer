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

/** What keeps an artifact from a member: the team's settings and the member's own optimizer filters */
export function poolRules(
  member: TeamOptMember,
  optConfig: OptConfig,
  teamOpt: TeamOpt,
  teamLocations: ReadonlySet<string>
) {
  // (characters outside the team whose artifacts are not taken)
  const notFrom = new Set<string>(teamOpt.excludedLocations ?? [])
  const excluded = new Set(teamOpt.excludedArtsOff ? [] : teamOpt.excludedArts)
  if (!teamOpt.excludedArtsOff && !teamOpt.useExcludedArts)
    for (const id of optConfig.artExclusion) excluded.add(id)
  const mainStatKeys = optConfig.mainStatKeys as Partial<
    Record<ArtifactSlotKey, string[]>
  >
  return {
    level: ({ level }: ICachedArtifact) =>
      level < teamOpt.levelLow || level > teamOpt.levelHigh,
    mainStat: ({ slotKey, mainStatKey }: ICachedArtifact) => {
      const mainStats = mainStatKeys[slotKey]
      return !!mainStats?.length && !mainStats.includes(mainStatKey)
    },
    excluded: ({ id }: ICachedArtifact) => excluded.has(id),
    /** By a character outside the team */
    worn: ({ location }: ICachedArtifact) =>
      !!location &&
      location !== member.location &&
      !teamLocations.has(location) &&
      (!teamOpt.useOtherChars || notFrom.has(location)),
  }
}

/** The artifacts a member may use (`poolRules`), without the ones `taken` by other members */
export function teamOptPool(
  arts: readonly ICachedArtifact[],
  member: TeamOptMember,
  optConfig: OptConfig,
  teamOpt: TeamOpt,
  teamLocations: ReadonlySet<string>,
  taken: ReadonlySet<string>
): ICachedArtifact[] {
  const breaks = poolRules(member, optConfig, teamOpt, teamLocations)
  return arts.filter(
    (art) =>
      !taken.has(art.id) &&
      !breaks.level(art) &&
      !breaks.mainStat(art) &&
      !breaks.excluded(art) &&
      !breaks.worn(art)
  )
}

/** The pools of a run's members (`teamOptPool`): what each may use at all is found once */
export function memberPools(
  arts: readonly ICachedArtifact[],
  optConfigs: Partial<Record<CharacterKey, OptConfig>>,
  teamOpt: TeamOpt,
  teamLocations: ReadonlySet<string>
) {
  const none = new Set<string>()
  const allowed = new Map<
    CharacterKey,
    { arts: ICachedArtifact[]; ids: ReadonlySet<string> }
  >()
  const allowedTo = (member: TeamOptMember) => {
    const known = allowed.get(member.characterKey)
    if (known) return known
    const optConfig = optConfigs[member.characterKey]
    const own = optConfig
      ? teamOptPool(arts, member, optConfig, teamOpt, teamLocations, none)
      : []
    const found = { arts: own, ids: new Set(own.map(({ id }) => id)) }
    allowed.set(member.characterKey, found)
    return found
  }
  return {
    mayUse: (member: TeamOptMember, { id }: ICachedArtifact) =>
      allowedTo(member).ids.has(id),
    /** The artifacts the member may use, without the ones `taken` by other members */
    poolOf: (member: TeamOptMember, taken: ReadonlySet<string> = none) =>
      allowedTo(member).arts.filter(({ id }) => !taken.has(id)),
  }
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
      ? teamOptWeaponCandidates(
          database,
          member,
          member.weaponId,
          teamOpt,
          teamLocations,
          new Set()
        )
      : []
    // (a weapon in several refinements: its effects are timed at the highest)
    const refinements: Record<string, number> = {}
    for (const { key, refinement } of weapons)
      refinements[key] = Math.max(refinements[key] ?? 1, refinement)
    next[ck] = {
      ...gear[ck],
      candidates: { sets, weapons: Object.keys(refinements), refinements },
    }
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

/**
 * The builds and weapons a run's play reads the team's stats with (a round's, a result's), and the
 * sets the members wear in it
 */
export type TeamGearContext = Pick<TeamState, 'builds' | 'weaponIds'> & {
  /** A set worn in place of a build's own (4 pieces; '': none that changes a play), by member */
  wears?: Partial<Record<CharacterKey, string>>
  /** Artifact stats on top of the builds', by member (what a play would be with them) */
  more?: Partial<Record<CharacterKey, Record<string, number>>>
  /** The most plays with random hits it is the average of (none: as many as it takes) */
  samples?: number
}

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
