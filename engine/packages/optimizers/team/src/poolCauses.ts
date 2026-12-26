import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import type {
  ArtifactSlotKey,
  CharacterKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type {
  ICachedArtifact,
  OptConfig,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import type { TeamOptBuilds } from './solveTypes'
import { poolRules, teamOptPool } from './teamState'

/** The levels a run's artifacts can be widened to, as its inventory settings have them */
const LEVELS = [16, 0] as const

/** A change of a run's inventory settings that gives it more pieces */
export interface TeamOptPoolChange {
  /** The artifacts every character outside the team wears */
  everyone?: true
  /** The artifacts from this level up */
  levelLow?: number
}

const REASONS = ['worn', 'level', 'mainStat', 'excluded'] as const
export type TeamOptPoolReason = (typeof REASONS)[number]

/** The artifacts that could have been used where a run stopped, but for its settings */
export interface TeamOptPoolCauses {
  /** Worn by characters outside the team */
  worn: number
  /** Not at the levels the run takes */
  level: number
  /** With a main stat not ticked for the members who need them */
  mainStat: number
  excluded: number
  /** Left out for more than one of these reasons… */
  several: number
  /** …which ones those are */
  severalFor?: TeamOptPoolReason[]
  /** The smallest changes of those settings that let the run go on */
  waysOut: TeamOptPoolChange[]
  /** The slots with fewer pieces to use than members who need one */
  crowded?: { slotKey: ArtifactSlotKey; pieces: number; members: number }[]
  /** Where no change helps: the pieces of each slot still missing with all of them */
  missing?: Partial<Record<ArtifactSlotKey, number>>
}

export const withPoolChange = <
  T extends Pick<
    TeamOpt,
    'useOtherChars' | 'excludedLocations' | 'levelLow' | 'levelHigh'
  >,
>(
  teamOpt: T,
  { everyone, levelLow }: TeamOptPoolChange
): T => ({
  ...teamOpt,
  ...(everyone && { useOtherChars: true, excludedLocations: undefined }),
  ...(levelLow !== undefined && { levelLow, levelHigh: 20 }),
})

/**
 * The changes `works` with: each kind on its own (of the levels, the highest), else both at once,
 * else none
 */
export function poolWaysOut(
  teamOpt: TeamOpt,
  works: (changed: TeamOpt) => boolean
): TeamOptPoolChange[] {
  const everyone: TeamOptPoolChange[] =
    teamOpt.useOtherChars && !teamOpt.excludedLocations?.length
      ? []
      : [{ everyone: true }]
  const levels = LEVELS.filter((level) => level < teamOpt.levelLow)
  const does = (change: TeamOptPoolChange) =>
    works(withPoolChange(teamOpt, change))
  const level = levels.find((levelLow) => does({ levelLow }))
  const alone = [
    ...everyone.filter(does),
    ...(level === undefined ? [] : [{ levelLow: level }]),
  ]
  if (alone.length) return alone
  const both = levels
    .flatMap((levelLow) => everyone.map((e) => ({ ...e, levelLow })))
    .find(does)
  return both ? [both] : []
}

/** The members (by index) who get no piece of their own, each with the pieces it may wear */
export function membersLeft(pools: readonly (readonly string[])[]): number[] {
  const wearer = new Map<string, number>()
  const give = (i: number, asked: Set<string>): boolean =>
    // (one with as many pieces as there are members always finds one)
    pools[i].slice(0, pools.length).some((id) => {
      if (asked.has(id)) return false
      asked.add(id)
      const other = wearer.get(id)
      if (other !== undefined && !give(other, asked)) return false
      wearer.set(id, i)
      return true
    })
  return pools.flatMap((_, i) => (give(i, new Set()) ? [] : [i]))
}

export interface PoolOwners {
  arts: readonly ICachedArtifact[]
  /** The members the run gives builds */
  members: readonly TeamOptMember[]
  optConfigs: Partial<Record<CharacterKey, OptConfig>>
  teamLocations: ReadonlySet<string>
  /** The pieces of the members it doesn't */
  held: ReadonlySet<string>
  /** What each one wears: a run may leave it there, also a piece it would not take */
  worn?: TeamOptBuilds
}

/** The pieces a member may wear with `teamOpt`, whoever of the others the run gives builds has them */
export const poolWith = (
  { arts, optConfigs, teamLocations, held }: PoolOwners,
  member: TeamOptMember,
  teamOpt: TeamOpt
) => {
  const optConfig = optConfigs[member.characterKey]
  return optConfig
    ? teamOptPool(arts, member, optConfig, teamOpt, teamLocations, held)
    : []
}

/** The slots where not every member can have a piece: who has none, and how many there are to use */
export function slotsMissing(owners: PoolOwners, teamOpt: TeamOpt) {
  const { arts, members, worn } = owners
  const pools = members.map((m) => poolWith(owners, m, teamOpt))
  return allArtifactSlotKeys.flatMap((slotKey) => {
    // (a slot the inventory has nothing for stays empty)
    if (!arts.some((a) => a.slotKey === slotKey)) return []
    const ids = pools.map((pool, i) => {
      const own = pool.filter((a) => a.slotKey === slotKey).map((a) => a.id)
      const on = worn?.[members[i].characterKey]?.[slotKey]
      return own.length && on && !own.includes(on) ? [on, ...own] : own
    })
    const left = membersLeft(ids)
    if (!left.length) return []
    return [
      {
        slotKey,
        left: left.map((i) => members[i]),
        /** The members with pieces for it, and those pieces */
        members: ids.filter((own) => own.length).length,
        pieces: new Set(ids.flat()).size,
      },
    ]
  })
}

/** Why pieces that members may not wear are left out: each counted once, for those it `suits` */
export function leftOut(
  { arts, members, optConfigs, teamLocations, held }: PoolOwners,
  teamOpt: TeamOpt,
  suits: (member: TeamOptMember, art: ICachedArtifact) => boolean
) {
  const counts = { worn: 0, level: 0, mainStat: 0, excluded: 0, several: 0 }
  const both = new Set<TeamOptPoolReason>()
  const rules = members.flatMap((member) => {
    const optConfig = optConfigs[member.characterKey]
    return optConfig
      ? [
          {
            member,
            breaks: poolRules(member, optConfig, teamOpt, teamLocations),
          },
        ]
      : []
  })
  for (const art of arts) {
    if (held.has(art.id)) continue
    // (for the member it is nearest to)
    const [why] = rules
      .filter(({ member }) => suits(member, art))
      .map(({ breaks }) => REASONS.filter((reason) => breaks[reason](art)))
      .sort((a, b) => a.length - b.length)
    if (!why?.length) continue
    counts[why.length > 1 ? 'several' : why[0]]++
    if (why.length > 1) for (const reason of why) both.add(reason)
  }
  return {
    ...counts,
    ...(both.size && { severalFor: REASONS.filter((r) => both.has(r)) }),
  }
}
