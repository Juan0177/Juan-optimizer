import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptGearComparison, TeamOptPick } from './solveTypes'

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
}

interface Candidate {
  changes: GearChange[]
  /** What the changes are worth one by one: the most promising are looked at first */
  worth: number
  /** What the builds at hand should reach, or it is played */
  expected: number
  known?: RatedTeam
}

/** Combinations looked at: with the builds at hand, and played as picks */
export interface ComboCounts {
  tried: number
  played: number
}

/** A combination this close to what its changes are worth one by one is not played */
const AS_EXPECTED = 0.002

/**
 * The best combinations of the members' changes. Many are tried with the builds the members'
 * own rankings found. Those that fall short of their changes one by one (a piece both want, an
 * Energy requirement one of them raises) or are not possible so are played as the picks that make
 * them: what one member gives up is free for the next, and the teammates are searched again.
 */
export async function findCombos({
  members,
  swaps,
  changesOf,
  freedFor,
  makesUpFor,
  isOpen,
  keyOf,
  tryOn,
  play,
  pairs,
  triples,
}: {
  members: readonly CharacterKey[]
  /** Changes that only work together: two members trading their gear */
  swaps: readonly GearChange[][]
  changesOf: (ck: CharacterKey) => readonly RatedChange[]
  /** What the member could take of the gear another's change gives up */
  freedFor: (ck: CharacterKey, given: GearChange) => readonly GearChange[]
  /** Whether one change lowers a requirement the other raises: together they may cost nothing */
  makesUpFor: (a: GearChange, b: GearChange) => boolean
  /** Whether a team may wear the changes together, and they belong in this ranking */
  isOpen: (changes: readonly GearChange[]) => boolean
  keyOf: (changes: readonly GearChange[]) => string
  /** The team in the builds at hand (none: it breaks a rule or a requirement) */
  tryOn: (changes: readonly GearChange[]) => Promise<RatedTeam | undefined>
  /** The team with each change picked beside those before it */
  play: (changes: readonly GearChange[]) => Promise<RatedTeam | undefined>
  pairs: ComboCounts
  triples: ComboCounts
}): Promise<GearCombo[]> {
  const seen = new Set<string>()
  const byWorth = (a: { worth: number }, b: { worth: number }) =>
    b.worth - a.worth
  const best = async (candidates: Candidate[], counts: ComboCounts) => {
    const open: Candidate[] = []
    for (const candidate of candidates.sort(byWorth)) {
      if (open.length >= counts.tried) break
      const key = keyOf(candidate.changes)
      if (seen.has(key) || !isOpen(candidate.changes)) continue
      seen.add(key)
      open.push({ ...candidate, known: await tryOn(candidate.changes) })
    }
    const short = open.filter(
      ({ known, expected }) => !known || known.worth < expected - AS_EXPECTED
    )
    for (const candidate of short.slice(0, counts.played)) {
      const played = await play(candidate.changes)
      if (played && !(played.worth <= (candidate.known?.worth ?? 0)))
        candidate.known = played
    }
    return open.flatMap(({ changes, known }): GearCombo[] =>
      known ? [{ changes, ...known }] : []
    )
  }
  const withNext = (given: GearChange[], worth: number): Candidate[] =>
    members
      .filter((ck) => given.every((change) => change.ck !== ck))
      .flatMap((ck) => [
        ...given
          .flatMap((change) => freedFor(ck, change))
          // (no ranking has looked at it on this member: it may do as well as the found team)
          .map((change) => ({
            changes: [...given, change],
            worth,
            expected: 1,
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
      ])
  const two = await best(
    [
      ...swaps.map((changes) => ({ changes, worth: 1, expected: 1 })),
      ...members.flatMap((ck) =>
        changesOf(ck).flatMap(({ change, worth }) => withNext([change], worth))
      ),
    ],
    pairs
  )
  const three = await best(
    two.flatMap(({ changes, worth }) => withNext(changes, worth)),
    triples
  )
  return [...two, ...three]
}
