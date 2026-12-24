// juanlab: three teams for Stygian Onslaught, the best three that can be used together
import type { TimedTeam, Trio } from './types'
import { BOSS_SECONDS } from './types'

/** No character and no piece in common */
export const fits = (a: TimedTeam, b: TimedTeam): boolean =>
  !a.characters.some((c) => b.characters.includes(c)) &&
  !a.gear.some((id) => b.gear.includes(id))

/** The time against a boss, when there is one: one that is no number of seconds above 0 is unknown too */
export const knownSeconds = (
  team: TimedTeam | undefined,
  boss: number
): number | undefined => {
  const seconds = team?.seconds[boss]
  return seconds !== undefined && seconds > 0 && Number.isFinite(seconds)
    ? seconds
    : undefined
}

/** A sum of times may differ this much by the order it is made in */
const TOLERANCE = 1e-6

/** A team for a boss, or none. Its `grade` then its `seconds` add up over the bosses: least is best */
interface Option {
  /** The team's place in the list given; -1: none */
  index: number
  id: string
  /**
   * Beaten, then covered, then enough Energy Recharge, then only weapons the user owns, as one whole
   * number
   */
  grade: number
  seconds: number
}

const NONE: Option = { index: -1, id: '', grade: 0, seconds: 0 }

/** The options for a boss, the best first: the teams of known time (`NONE` is not among them) */
function optionsFor(
  teams: readonly TimedTeam[],
  boss: number,
  bosses: number
): Option[] {
  // (no count is above `bosses`, so one never outweighs the count before it)
  const base = bosses + 1
  return teams
    .flatMap((team, index): Option[] => {
      const seconds = knownSeconds(team, boss)
      if (seconds === undefined) return []
      const beaten = seconds <= BOSS_SECONDS
      const grade =
        Number(team.unowned) +
        Number(team.erShort) * base -
        base ** 2 -
        (beaten ? base ** 3 : 0)
      return [{ index, id: team.id, grade, seconds }]
    })
    .sort(
      (a, b) => a.grade - b.grade || a.seconds - b.seconds || byId(a.id, b.id)
    )
}

/** The order of ids, the same on every machine */
export const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** `fits` for every two teams: those holding something in common are marked */
function conflictsOf(teams: readonly TimedTeam[]): Uint8Array[] {
  const holders = new Map<string, number[]>()
  teams.forEach(({ characters, gear }, i) => {
    for (const held of [...characters, ...gear.map((id) => `#${id}`)]) {
      const others = holders.get(held)
      if (others) others.push(i)
      else holders.set(held, [i])
    }
  })
  const conflicts = teams.map(() => new Uint8Array(teams.length))
  for (const sharing of holders.values())
    for (const i of sharing) for (const j of sharing) conflicts[i]![j] = 1
  return conflicts
}

/**
 * The best teams for the bosses, one each, that can be used together; undefined when no boss has any.
 * Most beaten first, then most covered, fewest short of Energy Recharge, fewest on a weapon not
 * owned, the lowest sum of times, then by id. A team is never put on a boss it has no known time for:
 * it would only keep its characters from the others
 */
export function bestTrio(
  teams: readonly TimedTeam[],
  bosses = 3
): Trio | undefined {
  const conflicts = conflictsOf(teams)
  let best: Option[] = Array.from({ length: bosses }, () => NONE)
  let bestGrade = 0
  let bestSeconds = 0

  /** Whether nothing of this grade and time can be as good as the best so far */
  const isWorse = (grade: number, seconds: number) =>
    grade > bestGrade ||
    (grade === bestGrade && seconds > bestSeconds + TOLERANCE)

  /** `left`: for each boss still without a choice, the options that go with those `chosen` */
  const choose = (
    chosen: readonly Option[],
    grade: number,
    seconds: number,
    left: readonly (readonly Option[])[]
  ) => {
    const [options, ...later] = left
    if (!options) {
      const order =
        grade - bestGrade ||
        seconds - bestSeconds ||
        chosen.reduce((o, { id }, i) => o || byId(id, best[i]!.id), 0)
      if (order < 0) {
        best = [...chosen]
        bestGrade = grade
        bestSeconds = seconds
      }
      return
    }
    // the most the later bosses can add, each with its best option
    const most = (lists: typeof left) =>
      lists.reduce(
        (sum, [first]) => ({
          grade: sum.grade + first!.grade,
          seconds: sum.seconds + first!.seconds,
        }),
        { grade: 0, seconds: 0 }
      )
    const loose = most(later)
    for (const option of options) {
      const g = grade + option.grade
      const s = seconds + option.seconds
      // (the options after this one are no better)
      if (isWorse(g + loose.grade, s + loose.seconds)) return
      const against = conflicts[option.index]
      const open = against
        ? later.map((list) =>
            list.filter(({ index }) => index < 0 || !against[index])
          )
        : later
      const tight = most(open)
      if (!isWorse(g + tight.grade, s + tight.seconds))
        choose([...chosen, option], g, s, open)
    }
  }
  choose(
    [],
    0,
    0,
    // (a boss may stay without a team, when nothing better is left)
    best.map((_, boss) => [...optionsFor(teams, boss, bosses), NONE])
  )

  const covered = best.filter((o) => o !== NONE).length
  if (!covered) return undefined
  return {
    teams: best.map(({ index }) => teams[index]),
    beaten: best.filter((o) => o !== NONE && o.seconds <= BOSS_SECONDS).length,
    covered,
    total: covered === bosses ? bestSeconds : undefined,
  }
}

/** Other teams of known time for a boss that go with the trio's teams for the others, the best first */
export function alternatives(
  trio: Trio,
  boss: number,
  teams: readonly TimedTeam[],
  max = 2
): TimedTeam[] {
  const others = trio.teams.filter((t, i) => t && i !== boss) as TimedTeam[]
  const free = teams.filter(
    (t) =>
      t.id !== trio.teams[boss]?.id && others.every((other) => fits(t, other))
  )
  return optionsFor(free, boss, trio.teams.length)
    .slice(0, max)
    .map(({ index }) => free[index]!)
}
