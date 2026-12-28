import { notEmpty } from '@genshin-optimizer/common/util'
import {
  canWield,
  isWeaponExcludedFor,
  teamOptWeaponCandidates,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ICachedWeapon } from '@genshin-optimizer/gi/db'
import type { OptimizeTeamRequest } from './solve'
import type { TeamSetup } from './teamSetup'
import type { TeamState } from './teamState'

/**
 * The weapons of the members optimized in a search that chooses them all at once. Copies of a
 * weapon that are ticked for the same members are one kind (its place in `weapons`): as many
 * members as there are copies may hold it.
 */
export function createTeamWeapons(
  { members, order, teamLocations }: TeamSetup,
  s: TeamState,
  { database, teamOpt }: Pick<OptimizeTeamRequest, 'database' | 'teamOpt'>
) {
  const nameOf = (w: ICachedWeapon) =>
    JSON.stringify([
      w.key,
      w.level,
      w.ascension,
      w.refinement,
      teamOpt.weaponEnergy[w.id] ?? {},
      order.map((m) => isWeaponExcludedFor(m.characterKey, w, teamOpt)),
    ])
  const weapons: ICachedWeapon[] = []
  const kinds = new Map<string, number>()
  const kindOf = (w: ICachedWeapon) => {
    const name = nameOf(w)
    let kind = kinds.get(name)
    if (kind === undefined) {
      kinds.set(name, (kind = weapons.length))
      weapons.push(w)
    }
    return kind
  }
  const heldNow = order.map(({ characterKey }) => {
    const id = s.weaponIds[characterKey]
    return id ? database.weapons.get(id) : undefined
  })
  /** What each member holds in `s` (none: it has no weapon) */
  const now = heldNow.every(notEmpty)
    ? (heldNow as ICachedWeapon[]).map(kindOf)
    : undefined
  const kept = new Set(
    members
      .filter((m) => !order.includes(m))
      .map((m) => s.weaponIds[m.characterKey])
      .filter(notEmpty)
  )
  const taken = teamOpt.shareWeapons ? new Set<string>() : kept
  /** The weapons ticked for each */
  const ticked = order.map((member, m) =>
    teamOpt.optimizeWeapons
      ? teamOptWeaponCandidates(
          database,
          member,
          s.weaponIds[member.characterKey] ?? member.weaponId,
          teamOpt,
          teamLocations,
          taken,
          // (whatever its teammates hold now: all are given out at once)
          { [member.characterKey]: s.weaponIds[member.characterKey] }
        ).map(kindOf)
      : now
        ? [now[m]]
        : []
  )
  const mayTake = (characterKey: CharacterKey, weapon: ICachedWeapon) =>
    canWield(characterKey, weapon) &&
    !isWeaponExcludedFor(characterKey, weapon, teamOpt)
  /** The copies there are of each (one left out stays with the member who has it) */
  const copies = weapons.map((): ICachedWeapon[] => [])
  for (const weapon of database.weapons.values) {
    const kind = kinds.get(nameOf(weapon))
    if (
      kind !== undefined &&
      !taken.has(weapon.id) &&
      (heldNow.includes(weapon) ||
        order.some((m) => mayTake(m.characterKey, weapon)))
    )
      copies[kind].push(weapon)
  }

  const isTicked = (m: number, kind: number) => ticked[m].includes(kind)
  const isLeft = (held: readonly number[], kind: number) =>
    !!teamOpt.shareWeapons ||
    held.filter((k) => k === kind).length < copies[kind].length
  /** The ticked weapons left for a member that holds another (none: it has to keep that) */
  const leftFor = (held: readonly number[], m: number): readonly number[] =>
    isTicked(m, held[m]) ? [] : ticked[m].filter((kind) => isLeft(held, kind))
  /** What each may hold: its own that is not ticked too, where its teammates may take all that are */
  const choices = ticked.map((kinds, m) => {
    const all = kinds.reduce((sum, kind) => sum + copies[kind].length, 0)
    return now && !kinds.includes(now[m]) && all < order.length
      ? [...kinds, now[m]]
      : kinds
  })
  /** Whether each holds a ticked weapon, or its own while none of those is left */
  const isAllowed = (held: readonly number[]) =>
    held.every(
      (kind, m) =>
        isTicked(m, kind) || (kind === now?.[m] && !leftFor(held, m).length)
    )

  /**
   * The ways to have `kind` on `m`: a copy of its own, else a teammate's in trade for its weapon, or
   * for the teammate's own that is not ticked
   */
  const waysTo = (
    held: readonly number[],
    m: number,
    kind: number
  ): (readonly number[])[] => {
    if (held[m] === kind) return []
    const withIt = held.map((k, at) => (at === m ? kind : k))
    if (teamOpt.shareWeapons || isLeft(held, kind)) return [withIt]
    const givers = held.flatMap((k, n) => (k === kind && n !== m ? [n] : []))
    const give = (n: number, other: number) =>
      withIt.map((k, at) => (at === n ? other : k))
    const trader = givers.find((n) => isTicked(n, held[m]))
    return [
      ...(trader === undefined ? [] : [give(trader, held[m])]),
      ...givers.flatMap((n) =>
        now && choices[n].includes(now[n]) && !isTicked(n, now[n])
          ? [give(n, now[n])]
          : []
      ),
    ]
  }
  const withKind = (held: readonly number[], m: number, kind: number) =>
    waysTo(held, m, kind).filter(isAllowed)

  /** `now`, a weapon that is not ticked for its member left for one that is (while one is free) */
  const start = now?.reduce<readonly number[]>(
    (held, kind, m) =>
      isTicked(m, kind)
        ? held
        : (ticked[m]
            .flatMap((k) => waysTo(held, m, k))
            .find((next) =>
              next.every((k, n) => isTicked(n, k) || k === held[n])
            ) ?? held),
    now
  )

  /** How far a copy moves: a free one, one held outside the team, a teammate's */
  const moves = ({ location }: ICachedWeapon) =>
    !location ? 0 : teamLocations.has(location) ? 2 : 1
  /** A copy for each member of the kinds they hold (none: there are too few, or they may not) */
  const handOut = (held: readonly number[]): ICachedWeapon[] | undefined => {
    if (!isAllowed(held)) return undefined
    if (teamOpt.shareWeapons)
      return held.map((kind, m) =>
        now?.[m] === kind ? heldNow[m]! : weapons[kind]
      )
    const used = new Set<string>()
    const given = held.map((kind, m) => {
      if (now?.[m] !== kind || taken.has(heldNow[m]!.id)) return undefined
      used.add(heldNow[m]!.id)
      return heldNow[m]!
    })
    for (const [m, kind] of held.entries()) {
      if (given[m]) continue
      const copy = copies[kind]
        .filter((w) => !used.has(w.id) && mayTake(order[m].characterKey, w))
        .sort((a, b) => moves(a) - moves(b))[0]
      if (!copy) return undefined
      used.add(copy.id)
      given[m] = copy
    }
    return given as ICachedWeapon[]
  }
  /**
   * The weapon `m` counts with when the members hold these kinds: each that has the same another
   * copy, while there are (what a copy does for the team's Energy counts once)
   */
  const weaponOf = (
    held: readonly (number | undefined)[],
    m: number
  ): ICachedWeapon | undefined => {
    const kind = held[m]
    if (kind === undefined) return undefined
    if (teamOpt.shareWeapons && now?.[m] === kind) return heldNow[m]
    const before = held.slice(0, m).filter((k) => k === kind).length
    const others =
      before && !teamOpt.shareWeapons
        ? copies[kind].filter((w) => w !== weapons[kind])
        : []
    return others[before - 1] ?? weapons[kind]
  }
  return {
    choices,
    copies,
    handOut,
    isAllowed,
    isTicked,
    kindOf,
    leftFor,
    now,
    start,
    weaponOf,
    weapons,
    withKind,
  }
}

export type TeamWeapons = ReturnType<typeof createTeamWeapons>
