// juanlab: find the best teams, the characters considered and those always in the team
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { BestTeamsPrefs, PoolBase } from './prefs'

const COMPANIONS = 3

export interface Pool {
  /** Considered, without the main, if one is given (nor another element of a Traveler main) */
  companions: CharacterKey[]
  /** Of them, those always in the team */
  locked: CharacterKey[]
  /** Enough of them for a team (the Travelers count as one) */
  enough: boolean
}

/** The characters there are now, which the choice is read with */
export interface CharacterLists {
  owned: readonly CharacterKey[]
  all: readonly CharacterKey[]
  /** Those that cannot join as the search's mode is: chosen or not, they are left out */
  out?: readonly CharacterKey[]
}

const baseOf = (base: PoolBase, { owned, all }: CharacterLists) =>
  base === 'mine' ? owned : base === 'all' ? all : []

const considered = (
  { base, added, ignored }: BestTeamsPrefs,
  lists: CharacterLists
) =>
  [...new Set([...baseOf(base, lists), ...added])].filter(
    (k) => !ignored.includes(k) && !lists.out?.includes(k)
  )

export const sameCharacter = (a: CharacterKey, b: CharacterKey) =>
  charKeyToLocCharKey(a) === charKeyToLocCharKey(b)

export function poolOf(
  prefs: BestTeamsPrefs,
  lists: CharacterLists,
  main?: CharacterKey
): Pool {
  const companions = considered(prefs, lists).filter(
    (k) => !main || !sameCharacter(k, main)
  )
  return {
    companions,
    locked: prefs.locked.filter((k) => companions.includes(k)),
    enough: new Set(companions.map(charKeyToLocCharKey)).size >= COMPANIONS,
  }
}

/** Whether its lock can be changed: three at most, and one Traveler */
export const canLock = ({ locked }: Pick<Pool, 'locked'>, key: CharacterKey) =>
  locked.includes(key) ||
  (locked.length < COMPANIONS && !locked.some((k) => sameCharacter(k, key)))

/** Considered or not; an ignored character is no longer locked */
export function toggleConsidered(
  prefs: BestTeamsPrefs,
  lists: CharacterLists,
  main: CharacterKey | undefined,
  key: CharacterKey
): BestTeamsPrefs {
  const without = (keys: CharacterKey[]) => keys.filter((k) => k !== key)
  const inBase = baseOf(prefs.base, lists).includes(key)
  const added = without(prefs.added)
  const ignored = without(prefs.ignored)
  return poolOf(prefs, lists, main).companions.includes(key)
    ? {
        ...prefs,
        added,
        ignored: inBase ? [...ignored, key] : ignored,
        locked: without(prefs.locked),
      }
    : { ...prefs, added: inBase ? added : [...added, key], ignored }
}

/** Always in the team or not; a locked character is considered */
export function toggleLock(
  prefs: BestTeamsPrefs,
  lists: CharacterLists,
  main: CharacterKey,
  key: CharacterKey
): BestTeamsPrefs {
  const pool = poolOf(prefs, lists, main)
  if (!canLock(pool, key)) return prefs
  if (pool.locked.includes(key))
    return { ...prefs, locked: prefs.locked.filter((k) => k !== key) }
  const on = pool.companions.includes(key)
    ? prefs
    : toggleConsidered(prefs, lists, main, key)
  return { ...on, locked: [...pool.locked, key] }
}

/** Mine, All or None: those alone, the locks among them kept */
export function choosePool(
  prefs: BestTeamsPrefs,
  lists: CharacterLists,
  base: PoolBase
): BestTeamsPrefs {
  const keys = baseOf(base, lists)
  return {
    ...prefs,
    base,
    added: [],
    ignored: [],
    locked: prefs.locked.filter((k) => keys.includes(k)),
  }
}

/**
 * How many possible teams have a rotation made for them (the search then checks that it plays at
 * the members' constellations)
 */
export function readyTeams(
  rotations: readonly { members: readonly CharacterKey[] }[],
  main: CharacterKey,
  { companions, locked }: Pool
): number {
  const teams = new Set<string>()
  for (const { members } of rotations) {
    const others = members.filter((k) => k !== main)
    if (
      members.includes(main) &&
      others.length === COMPANIONS &&
      others.every((k) => companions.includes(k)) &&
      locked.every((k) => others.includes(k))
    )
      teams.add([...others].sort().join('|'))
  }
  return teams.size
}
