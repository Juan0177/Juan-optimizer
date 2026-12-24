// juanlab: find the best teams, the characters considered and those always in the team
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { BestTeamsPrefs } from './prefs'

const COMPANIONS = 3

export interface Pool {
  /** Considered, without the main (nor another element of a Traveler main) */
  companions: CharacterKey[]
  /** Of them, those always in the team */
  locked: CharacterKey[]
  /** Enough of them for a team (the Travelers count as one) */
  enough: boolean
}

const considered = (
  { pool, ignored }: BestTeamsPrefs,
  owned: readonly CharacterKey[]
) => (pool ?? owned).filter((k) => !ignored.includes(k))

export const sameCharacter = (a: CharacterKey, b: CharacterKey) =>
  charKeyToLocCharKey(a) === charKeyToLocCharKey(b)

export function poolOf(
  prefs: BestTeamsPrefs,
  owned: readonly CharacterKey[],
  main: CharacterKey
): Pool {
  const companions = considered(prefs, owned).filter(
    (k) => !sameCharacter(k, main)
  )
  return {
    companions,
    locked: prefs.locked.filter((k) => companions.includes(k)),
    enough: new Set(companions.map(charKeyToLocCharKey)).size >= COMPANIONS,
  }
}

/** Whether its lock can be changed: three at most, and one Traveler */
export const canLock = ({ locked }: Pool, key: CharacterKey) =>
  locked.includes(key) ||
  (locked.length < COMPANIONS && !locked.some((k) => sameCharacter(k, key)))

/** Considered or not; an ignored character is no longer locked */
export function toggleConsidered(
  prefs: BestTeamsPrefs,
  owned: readonly CharacterKey[],
  main: CharacterKey,
  key: CharacterKey
): BestTeamsPrefs {
  const ignored = prefs.ignored.filter((k) => k !== key)
  if (poolOf(prefs, owned, main).companions.includes(key))
    return {
      ...prefs,
      ignored: [...ignored, key],
      locked: prefs.locked.filter((k) => k !== key),
    }
  const base = prefs.pool ?? owned
  return {
    ...prefs,
    ignored,
    ...(!base.includes(key) && { pool: [...base, key] }),
  }
}

/** Always in the team or not; a locked character is considered */
export function toggleLock(
  prefs: BestTeamsPrefs,
  owned: readonly CharacterKey[],
  main: CharacterKey,
  key: CharacterKey
): BestTeamsPrefs {
  const pool = poolOf(prefs, owned, main)
  if (!canLock(pool, key)) return prefs
  if (pool.locked.includes(key))
    return { ...prefs, locked: prefs.locked.filter((k) => k !== key) }
  const on = pool.companions.includes(key)
    ? prefs
    : toggleConsidered(prefs, owned, main, key)
  return { ...on, locked: [...pool.locked, key] }
}

/** Mine (`undefined`), All or None: those alone, the locks among them kept */
export function choosePool(
  prefs: BestTeamsPrefs,
  owned: readonly CharacterKey[],
  pool: CharacterKey[] | undefined
): BestTeamsPrefs {
  const { pool: _, ...rest } = prefs
  const base = pool ?? owned
  return {
    ...rest,
    ...(pool && { pool }),
    ignored: [],
    locked: prefs.locked.filter((k) => base.includes(k)),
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
