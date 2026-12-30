import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptGearComparison, TeamOptPick } from './solveTypes'
import { teamOptSetKey } from './solveTypes'

/** A member's change of gear, as a pick by hand (`artifactIds`: the build its ranking found) */
export type GearChange = TeamOptPick & { ck: CharacterKey }

/** A change, and the team's damage with it as a share of the found team's */
export interface RatedChange {
  change: GearChange
  worth: number
}

/** A team made by changes, and its damage as a share of the found team's */
export interface RatedTeam {
  gear: TeamOptGearComparison
  worth: number
}

/** Changes of several members, and the best team known with them */
export interface GearCombo extends RatedTeam {
  changes: GearChange[]
  /** The orders of picks not played yet */
  unplayed: GearChange[][]
}

interface Candidate {
  changes: GearChange[]
  /** What it may reach, by what its changes are worth: the most promising are looked at first */
  worth: number
  /** What the builds at hand should reach, or it is played */
  expected: number
  /** `expected` only says what it could be: no ranking has looked at one of the changes */
  isGuess?: boolean
}

export interface ComboLimits {
  /** Combinations looked at with the builds at hand, and played as picks */
  tried: number
  played: number
  /** Teams a list shows: once so many are better than all that is open can be, the rest is left */
  wanted: number
}

/** A combination this close to what its changes are worth one by one is not played */
const AS_EXPECTED = 0.002
/** How far a combination may go beyond what its changes are worth one by one */
const BEYOND = 0.01
/** A combination this close to those listed is played whoever picks first */
const NEAR = 0.005
const ROUNDING = 1e-6

const isWeaponOnly = ({ set, setPair }: GearChange) => !set && !setPair

/**
 * The best combinations of the members' changes, the most promising first: each good one is taken
 * further by one more change. One is tried with the builds the members' own rankings found. If it
 * falls short of its changes one by one (a piece both want, an Energy requirement one of them
 * raises) or is not possible so, it is played as the picks that make it: what one member gives up
 * is free for the next, and the teammates are searched again.
 */
export async function findCombos({
  members,
  swaps,
  changesOf,
  bothOf,
  freedFor,
  makesUpFor,
  isOpen,
  keyOf,
  tryOn,
  play,
  looked,
  earlier,
  known,
  limits,
}: {
  members: readonly CharacterKey[]
  /** Changes that only work together: two members trading their gear */
  swaps: readonly GearChange[][]
  /** The member's other weapons, and its other sets with the weapon it has */
  changesOf: (ck: CharacterKey) => readonly RatedChange[]
  /** A member's other weapon in other sets (none: it has both, or its own build wears them) */
  bothOf: (weapon: GearChange, sets: GearChange) => GearChange | undefined
  /** What the member could take of the gear another's change gives up */
  freedFor: (ck: CharacterKey, given: GearChange) => readonly GearChange[]
  /** Whether one change lowers a requirement the other raises: together they may cost nothing */
  makesUpFor: (a: GearChange, b: GearChange) => boolean
  /** Whether a team may wear the changes together */
  isOpen: (changes: readonly GearChange[]) => boolean
  keyOf: (changes: readonly GearChange[]) => string
  /** The team in the builds at hand (none: it breaks a rule or a requirement) */
  tryOn: (changes: readonly GearChange[]) => Promise<RatedTeam | undefined>
  /** The team with each change picked beside those before it */
  play: (changes: readonly GearChange[]) => Promise<RatedTeam | undefined>
  /** The combinations a search has looked at, by `keyOf`: this one leaves them out, and adds its */
  looked: Set<string>
  /** What such a search found, taken further by this one (and played where it was not) */
  earlier: readonly GearCombo[]
  /** What the other teams listed are worth */
  known: readonly number[]
  limits: ComboLimits
}): Promise<GearCombo[]> {
  const open = new Map<string, Candidate>()
  const found: GearCombo[] = []
  const add = (candidates: readonly Candidate[]) => {
    for (const candidate of candidates) {
      const key = keyOf(candidate.changes)
      if (looked.has(key) || !((open.get(key)?.worth ?? 0) < candidate.worth))
        continue
      open.set(key, candidate)
    }
  }
  const further = (given: readonly GearChange[], worth: number) =>
    members.flatMap((ck): Candidate[] => {
      const own = given.find((change) => change.ck === ck)
      if (own)
        return changesOf(ck).flatMap((next) => {
          const both =
            isWeaponOnly(own) === isWeaponOnly(next.change)
              ? undefined
              : isWeaponOnly(own)
                ? bothOf(own, next.change)
                : bothOf(next.change, own)
          const expected = worth + next.worth - 1
          return both
            ? [
                {
                  changes: given.map((c) => (c === own ? both : c)),
                  worth: expected,
                  expected,
                },
              ]
            : []
        })
      return [
        ...given
          .flatMap((change) => freedFor(ck, change))
          // (no ranking has looked at it on this member: it may do as well as the found team)
          .map((change) => ({
            changes: [...given, change],
            worth,
            expected: 1,
            isGuess: true,
          })),
        ...changesOf(ck).map((next) => {
          const both = given.some((change) => makesUpFor(change, next.change))
            ? worth
            : worth + next.worth - 1
          return {
            changes: [...given, next.change],
            worth: both,
            expected: both,
          }
        }),
      ]
    })
  const worths = new Map(
    members.flatMap((ck) =>
      changesOf(ck).map(({ change, worth }) => [keyOf([change]), worth])
    )
  )
  /**
   * The same changes but one, which is another of that member's of the same kind (it gives up the
   * same): as much better or worse as alone
   */
  const alike = (given: readonly GearChange[], worth: number) =>
    given.length < 2
      ? []
      : given.flatMap((change) => {
          const own = worths.get(keyOf([change]))
          return own === undefined
            ? []
            : changesOf(change.ck)
                .filter(
                  (other) => isWeaponOnly(other.change) === isWeaponOnly(change)
                )
                .map((other): Candidate => {
                  const expected = worth + other.worth - own
                  return {
                    changes: given.map((c) =>
                      c === change ? other.change : c
                    ),
                    worth: expected,
                    expected,
                  }
                })
        })
  add(
    swaps.map((changes) => ({
      changes: [...changes],
      worth: 1,
      expected: 1,
      isGuess: true,
    }))
  )
  // What a member gives up may be worth more to a teammate than it was to the member, whatever the
  // member's change costs alone. Each such hand-over is tried early, with the change that costs least.
  const handed = new Set<string>()
  for (const { change } of members
    .flatMap((ck) => changesOf(ck))
    .sort((a, b) => b.worth - a.worth))
    for (const taker of members) {
      if (taker === change.ck) continue
      for (const taken of freedFor(taker, change)) {
        const key = keyOf([taken])
        if (handed.has(key) || !isOpen([change, taken])) continue
        handed.add(key)
        add([
          { changes: [change, taken], worth: 1, expected: 1, isGuess: true },
        ])
      }
    }
  for (const ck of members)
    for (const { change, worth } of changesOf(ck)) add(further([change], worth))
  /** What the combinations found are worth */
  const measured = new Map(
    earlier.map(({ changes, worth }) => [keyOf(changes), worth])
  )
  /** How much more two changes are worth together than one by one, as far as that is known */
  const together = (a: GearChange, b: GearChange) => {
    const both = measured.get(keyOf([a, b]))
    const next = worths.get(keyOf([b])) ?? 1
    return both !== undefined
      ? both - (worths.get(keyOf([a])) ?? 1) - next + 1
      : makesUpFor(a, b)
        ? 1 - next
        : 0
  }
  /** The most the changes may be worth by those of them already tried together */
  const mostOf = (changes: readonly GearChange[]) =>
    Math.min(
      ...changes.map((next) => {
        const others = changes.filter((change) => change !== next)
        const known =
          others.length > 1 ? measured.get(keyOf(others)) : undefined
        return known === undefined
          ? Number.POSITIVE_INFINITY
          : others.reduce(
              (sum, other) => sum + together(other, next),
              known + (worths.get(keyOf([next])) ?? 1) - 1
            )
      })
    )
  for (const { changes, worth } of earlier)
    add([...further(changes, worth), ...alike(changes, worth)])
  /** The least a team has to be worth to be among those wanted */
  const least = () =>
    [...known, ...[...earlier, ...found].map(({ worth }) => worth)].sort(
      (a, b) => b - a
    )[limits.wanted - 1] ?? 0
  let tried = 0
  let played = 0
  const isNear = (worth: number | undefined) =>
    worth !== undefined && worth + NEAR >= least()
  /**
   * The orders to pick the changes in, as who picks first has the choice of a piece both want. A
   * member that takes what another gives up picks right after that one: before, it isn't free, and
   * later a third may have taken pieces of it.
   */
  const ordersOf = (changes: readonly GearChange[]) => {
    const takes = (change: GearChange, given: GearChange) =>
      freedFor(change.ck, given).some((taken) =>
        isWeaponOnly(taken)
          ? taken.weaponId === change.weaponId
          : teamOptSetKey(taken) === teamOptSetKey(change)
      )
    const placed = new Set<GearChange>()
    const inTurn = (change: GearChange): GearChange[] => {
      if (placed.has(change)) return []
      placed.add(change)
      return [
        change,
        ...changes.filter((next) => takes(next, change)).flatMap(inTurn),
      ]
    }
    const hands = changes
      .filter((change) => !changes.some((given) => takes(change, given)))
      .map(inTurn)
    // (a trade: each takes the other's)
    const trades = changes.map(inTurn).filter((group) => group.length)
    const groups = [...hands, ...trades]
    return groups.length > 1
      ? [groups.flat(), [...groups].reverse().flat()]
      : trades.length
        ? [groups[0], [...groups[0]].reverse()]
        : groups
  }
  /** The team as picked in this order, if that beats `team` */
  const playedAs = async (
    order: readonly GearChange[],
    team: RatedTeam | undefined,
    most = limits.played
  ) => {
    if (played >= most) return team
    played++
    const picked = await play(order)
    return picked && !(picked.worth <= (team?.worth ?? 0)) ? picked : team
  }
  const failed: (readonly GearChange[])[] = []
  /** Whether some of the changes were not possible together, and no other makes up for one */
  const isHopeless = (changes: readonly GearChange[]) => {
    const keys = changes.map((change) => keyOf([change]))
    return failed.some((some) => {
      const those = some.map((change) => keyOf([change]))
      return (
        those.every((key) => keys.includes(key)) &&
        !changes.some(
          (other, i) =>
            !those.includes(keys[i]) &&
            some.some((change) => makesUpFor(change, other))
        )
      )
    })
  }
  /** The most promising combination open: of equals, the first */
  const mostPromising = (): [key: string, own: Candidate] | undefined => {
    let first = ''
    let best: Candidate | undefined
    for (const [key, candidate] of open)
      if (!best || candidate.worth > best.worth) {
        first = key
        best = candidate
      }
    return best && [first, best]
  }
  /** Those that had to be played when no plays were left */
  const left: string[] = []
  while (tried < limits.tried) {
    const next = mostPromising()
    if (!next) break
    const [key, { changes, worth, expected, isGuess }] = next
    if (worth + BEYOND < least()) break
    open.delete(key)
    if (!isOpen(changes) || isHopeless(changes)) continue
    const most = mostOf(changes)
    if (most < worth - ROUNDING) {
      open.set(key, { changes, worth: most, expected: most })
      continue
    }
    looked.add(key)
    tried++
    let team = await tryOn(changes)
    const unplayed = ordersOf(changes)
    let orders = 0
    while (unplayed.length && played < limits.played) {
      if (team && team.worth >= expected - AS_EXPECTED) break
      if (orders && !isNear(team?.worth) && (isGuess || !isNear(expected)))
        break
      orders++
      team = await playedAs(unplayed.shift()!, team)
    }
    if (!team) {
      if (orders) failed.push(changes)
      else left.push(key)
      continue
    }
    found.push({ changes, unplayed, ...team })
    measured.set(key, team.worth)
    add([...further(changes, team.worth), ...alike(changes, team.worth)])
  }
  for (const key of left) looked.delete(key)
  // (those listed are as good as picked, whoever picks first)
  const most = limits.played + limits.wanted
  for (const combo of [...earlier, ...found])
    while (combo.unplayed.length && played < most && isNear(combo.worth))
      Object.assign(combo, await playedAs(combo.unplayed.shift()!, combo, most))
  return found
}
