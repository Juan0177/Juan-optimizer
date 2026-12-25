// juanlab: three teams for Stygian Onslaught, which known team to estimate next
import { FIGHT_LIMIT } from '@genshin-optimizer/engine/fight'
import type {
  CharacterKey,
  LocationCharacterKey,
} from '@genshin-optimizer/gi/consts'
import { bestTrio, byId, knownSeconds } from './trio'
import type { TimedTeam, Trio } from './types'

/** A team not tried is guessed to take this much of its main's best time: hopeful, so that it is tried */
export const OPTIMISM = 0.9
/** The most a time is taken to grow (its logarithm) from one place to the next */
export const SLOPE_MAX = 0.05
/** So that of two guesses alike the team of the better place comes first */
const PLACE_SHARE = 1e-5

/** A team tried, with its candidate's score */
export interface Scored {
  team: TimedTeam
  score: number
}

/** A known candidate not tried */
export interface Waiting {
  /** As a `TimedTeam`'s */
  id: string
  main: CharacterKey
  characters: LocationCharacterKey[]
  score: number
  /** Whether it can beat each boss at all (`canBeat`); not given: every one */
  beats?: readonly boolean[]
}

/** By id: the place of each team among its main's known candidates, 0 for the highest score */
export function placesOf(
  tried: readonly Scored[],
  waiting: readonly Waiting[]
): Map<string, number> {
  const known = [
    ...tried.map(({ team: { id, main }, score }) => ({ id, main, score })),
    ...waiting,
  ].sort((a, b) => b.score - a.score || byId(a.id, b.id))
  const places = new Map<string, number>()
  const counts = new Map<CharacterKey, number>()
  for (const { id, main } of known) {
    if (places.has(id)) continue
    const place = counts.get(main) ?? 0
    places.set(id, place)
    counts.set(main, place + 1)
  }
  return places
}

const mean = (xs: readonly number[]) =>
  xs.reduce((a, b) => a + b, 0) / xs.length

/**
 * How much the logarithm of a time grows from one place to the next: least squares over the teams
 * tried, those of each main against each boss about their own means. Within 0 and `SLOPE_MAX`
 */
export function slopeOf(
  tried: readonly Scored[],
  places: ReadonlyMap<string, number>,
  bosses = 3
): number {
  // (in one order, as a sum of times may differ by it)
  const teams = tried.map((t) => t.team).sort((a, b) => byId(a.id, b.id))
  let together = 0
  let spread = 0
  for (const main of new Set(teams.map((t) => t.main)))
    for (let boss = 0; boss < bosses; boss++) {
      const points = teams.flatMap((team) => {
        const seconds = knownSeconds(team, boss)
        return team.main === main && seconds !== undefined
          ? [{ place: places.get(team.id) ?? 0, log: Math.log(seconds) }]
          : []
      })
      // (one alone is its own mean: it adds nothing)
      const place = mean(points.map((p) => p.place))
      const log = mean(points.map((p) => p.log))
      for (const p of points) {
        together += (p.place - place) * (p.log - log)
        spread += (p.place - place) ** 2
      }
    }
  return spread ? Math.min(SLOPE_MAX, Math.max(0, together / spread)) : 0
}

/**
 * A team not tried, at the times it may take: against each boss a little less than the best its
 * main's tried teams give, each moved from its place to this one's. Where they give none, the longest a
 * fight may take: it is then tried only while no better team is known for that boss. A boss it cannot
 * beat: none
 */
export function guessTeam(
  { id, main, characters, beats }: Waiting,
  tried: readonly Scored[],
  places: ReadonlyMap<string, number>,
  slope: number,
  bosses = 3
): TimedTeam {
  const place = places.get(id) ?? 0
  const own = tried.flatMap(({ team }) => (team.main === main ? [team] : []))
  const seconds = Array.from({ length: bosses }, (_, boss) => {
    if (beats?.[boss] === false) return undefined
    const times = own.flatMap((team) => {
      const time = knownSeconds(team, boss)
      return time === undefined
        ? []
        : [time * Math.exp(slope * (place - (places.get(team.id) ?? 0)))]
    })
    const best = times.length ? OPTIMISM * Math.min(...times) : FIGHT_LIMIT
    return best * (1 + PLACE_SHARE * place)
  })
  return {
    id,
    main,
    characters,
    gear: [],
    seconds,
    full: seconds.map(() => false),
    erShort: false,
    unowned: false,
  }
}

/**
 * The waiting team to estimate next (its id): one of the best trio there would be if each took the time
 * guessed, the one for the boss that needs it most in `trio`, the best of the teams tried (of two that
 * need it as much, the first). Undefined when that trio has none of them: no team known is expected to
 * help
 */
export function nextTeam(
  tried: readonly Scored[],
  waiting: readonly Waiting[],
  trio: Trio | undefined,
  bosses = 3
): string | undefined {
  const places = placesOf(tried, waiting)
  const slope = slopeOf(tried, places, bosses)
  const teams = tried.map((t) => t.team)
  const ids = new Set(teams.map((t) => t.id))
  const guesses = new Set(
    waiting
      .filter((w) => !ids.has(w.id))
      .map((w) => guessTeam(w, tried, places, slope, bosses))
  )
  const hoped = bestTrio([...teams, ...guesses], bosses)
  const need = (boss: number) =>
    knownSeconds(trio?.teams[boss], boss) ?? Number.MAX_VALUE
  return hoped?.teams
    .flatMap((team, boss) =>
      team && guesses.has(team) ? [{ id: team.id, need: need(boss) }] : []
    )
    .sort((a, b) => b.need - a.need)[0]?.id
}
