import { simulateRotation } from './simulate'
import type { SimulationResult } from './simulationTypes'
import { likeliest } from './skillResets'

export type RotationSampleOptions = Parameters<typeof simulateRotation>[0] & {
  /**
   * Of a random kit's samples with a Sacrificial weapon, only these: the first ones or as many
   * again (another worker plays the others; the first tell whether they count, `resetsCame`)
   */
  batch?: 0 | 1
  /**
   * Of a random kit's samples only the first, as it is among all of them, and of the ways a
   * Sacrificial weapon's resets can fall only the likeliest
   */
  firstOnly?: boolean
}

export type RotationSample = NonNullable<SimulationResult['samples']>[number]

/** The most ways a play's Sacrificial resets can fall that are each played */
const RESET_WAYS = 24
/** As many of the likeliest are enough where they are this much of all ways */
const LIKELIEST_WAYS = 6
const LIKELIEST_SHARE = 0.85
/** The chance at which ways are not worth their plays, and where there are few */
const WAYS_LEFT = 0.02
const FEW_WAYS_LEFT = 0.005
/** As often are the ways' chances made to fit (`fitted`) */
const FIT_ROUNDS = 10
/** A part of a draw this small is none */
const ROUNDING = 1e-9
/**
 * Each reset's draw in ten plays, in tenths: every one falls each way as often as its chance says,
 * and any two of them together as often as two that have nothing to do with each other (as near as
 * ten plays can, at each refinement's chance)
 */
const TENTHS = [
  '0123456789',
  '0187246953',
  '3614870952',
  '4516937280',
  '6149802537',
  '9024658731',
  '0927138546',
  '2154697038',
]

/** One reset as a play asks for it: which one it is, and its chances */
interface AskedReset {
  id: string
  chances: readonly number[]
}

/** One way a play's resets can fall: the resets it asks for and its picks of them */
interface ResetWay {
  asked: AskedReset[]
  picks: number[]
  result: SimulationResult
}

/** A way as much as it counts */
interface CountedWay {
  way: ResetWay
  chance: number
}

type PickAsked = (asked: AskedReset, picks: readonly number[]) => number

/**
 * The ways a play's Sacrificial resets can fall, as far as the play notices them, each with its
 * chance: the likeliest, if a few are most of them. Else (a reset asked for in every rotation) those
 * are all alike, and ten plays with the resets drawn evenly tell more (`TENTHS`). Either way what
 * they leave out is made up for (`fittedWays`).
 */
export function* resetWays(
  options: RotationSampleOptions
): Generator<undefined, RotationSample[]> {
  const play = resetPlays(options)
  const usual = play(({ chances }) => likeliest(chances))
  const few = likeliestShare(usual) >= LIKELIEST_SHARE
  if (!few) yield
  const drawn = few
    ? drawnWays(play, [() => [0, 1]], LIKELIEST_WAYS, FEW_WAYS_LEFT)
    : drawnWays(play, tenthDraws(), RESET_WAYS, WAYS_LEFT)
  const ways = yield* fittedWays(play, yield* drawn)
  // (the first is the play that is shown: `summarizeSamples`)
  const isUsual = ({ way }: CountedWay) => way.result === usual.result
  return [...ways.filter(isUsual), ...ways.filter((w) => !isUsual(w))].map(
    ({ way, chance }) => ({ probability: chance, result: way.result })
  )
}

/** Plays a rotation with its resets picked; one whose resets fell so before is not played again */
function resetPlays(options: RotationSampleOptions) {
  const forks = new Map<string, AskedReset>()
  const ends = new Map<string, SimulationResult>()
  return (pick: PickAsked): ResetWay => {
    const asked: AskedReset[] = []
    const picks: number[] = []
    const take = (reset: AskedReset) => {
      const picked = pick(reset, picks)
      asked.push(reset)
      picks.push(picked)
      return picked
    }
    for (;;) {
      const at = picks.join()
      const reset = forks.get(at)
      if (!reset) break
      take(reset)
    }
    const known = picks.length
    let result = ends.get(picks.join())
    if (!result) {
      let next = 0
      result = simulateRotation({
        ...options,
        pickReset: (chances, { member, rotation }) => {
          if (next < known) return picks[next++]
          const turn = `${member} ${rotation} `
          const nth = asked.filter(({ id }) => id.startsWith(turn)).length
          const reset = { id: turn + nth, chances }
          forks.set(picks.join(), reset)
          return take(reset)
        },
      })
      ends.set(picks.join(), result)
    }
    return { asked, picks, result }
  }
}

/** How much of all ways its resets can fall the likeliest few are, going by one way of theirs */
function likeliestShare({ asked }: ResetWay) {
  let ways = [1]
  for (const { chances } of asked)
    ways = ways
      .flatMap((way) => chances.map((chance) => way * chance))
      .sort((a, b) => b - a)
      .slice(0, LIKELIEST_WAYS)
  return ways.reduce((sum, way) => sum + way, 0)
}

/** A part of [0, 1): what a reset draws there decides how it falls */
type Draw = readonly [from: number, to: number]

/** What each reset draws in some of the plays, by which reset it is */
type Draws = (reset: string) => Draw

/** The part of a draw that takes each way by its chance, as its share of the draw */
function sharesOf(chances: readonly number[], [from, to]: Draw) {
  let at = 0
  return chances.map((chance, i) => {
    const start = Math.max(from, at)
    at = i < chances.length - 1 ? at + chance : 1
    const share = (Math.min(to, at) - start) / (to - from)
    return share > ROUNDING ? share : 0
  })
}

/** Ten plays' draws (`TENTHS`), each reset's as it is first asked for */
function tenthDraws(): Draws[] {
  const known = new Map<string, string>()
  const tenthsOf = (reset: string) => {
    let own = known.get(reset)
    if (!own) known.set(reset, (own = TENTHS[known.size % TENTHS.length]))
    return own
  }
  return Array.from({ length: 10 }, (_, play) => (reset: string): Draw => {
    const tenth = Number(tenthsOf(reset)[play])
    return [tenth / 10, (tenth + 1) / 10]
  })
}

/**
 * The ways these draws make the resets fall, each with its chance: the likeliest first, at most
 * `most`, until those left have no more chance than `least`. They count as the ways played that
 * went as they did for the longest.
 */
function* drawnWays(
  play: ReturnType<typeof resetPlays>,
  draws: readonly Draws[],
  most: number,
  least: number
): Generator<undefined, CountedWay[]> {
  /** By the draws and the picks before it: each pick's shares, and those a way played took */
  const forks = new Map<string, { shares: number[]; taken: Set<number> }>()
  const open = draws.map((_, of) => ({
    of,
    picks: [] as number[],
    chance: 1 / draws.length,
  }))
  const played: { of: number; way: ResetWay }[] = []
  let left = 1
  while (open.length && left > least && played.length < most) {
    if (played.length) yield
    const next = open.reduce((a, b) => (b.chance > a.chance ? b : a))
    open.splice(open.indexOf(next), 1)
    const { of } = next
    let { chance } = next
    const way = play(({ id, chances }, picks) => {
      const at = `${of} ${picks}`
      let fork = forks.get(at)
      if (!fork) {
        const shares = sharesOf(chances, draws[of](id))
        forks.set(at, (fork = { shares, taken: new Set() }))
      }
      const { shares, taken } = fork
      const known = next.picks[picks.length]
      const picked = known ?? likeliest(shares)
      if (known === undefined) {
        shares.forEach((share, i) => {
          if (i !== picked && share)
            open.push({ of, picks: [...picks, i], chance: chance * share })
        })
        chance *= shares[picked]
      }
      taken.add(picked)
      return picked
    })
    left -= chance
    played.push({ of, way })
  }
  // (several draws may be one way)
  const ways = new Map<SimulationResult, CountedWay>()
  for (const { of, way } of played) {
    const chance = way.picks.reduce((product, picked, i) => {
      const { shares, taken } = forks.get(`${of} ${way.picks.slice(0, i)}`)!
      const all = [...taken].reduce((sum, pick) => sum + shares[pick], 0)
      return (product * shares[picked]) / all
    }, 1 / draws.length)
    const known = ways.get(way.result)
    if (known) known.chance += chance
    else ways.set(way.result, { way, chance })
  }
  return [...ways.values()]
}

/** One of the ways a reset can fall: its chance, and which ways it falls so in */
interface Fall {
  chance: number
  ways: number[]
}

const resetKey = ({ id, chances }: AskedReset) => `${id} ${chances}`

/** What the ways ask for: each reset with how it falls in them */
function fallsOf(ways: readonly CountedWay[]) {
  const resets = new Map<string, Fall[]>()
  ways.forEach(({ way: { asked, picks } }, way) => {
    asked.forEach((reset, i) => {
      const key = resetKey(reset)
      const falls =
        resets.get(key) ?? reset.chances.map((chance) => ({ chance, ways: [] }))
      resets.set(key, falls)
      falls[picks[i]].ways.push(way)
    })
  })
  return resets
}

/**
 * The ways with their chances made to fit: of those that ask for a reset, as much falls each way as
 * its chance says, also where the resets before decide whether it is asked for at all
 */
function fitted(
  ways: readonly CountedWay[],
  resets: ReadonlyMap<string, Fall[]>
): CountedWay[] {
  const fit = ways.map((way) => ({ ...way }))
  const count = ({ ways }: Fall) =>
    ways.reduce((sum, way) => sum + fit[way].chance, 0)
  for (let round = 0; round < FIT_ROUNDS; round++)
    for (const falls of resets.values()) {
      const counts = falls.map(count)
      if (!counts.every((x) => x > 0)) continue
      const all = counts.reduce((a, b) => a + b, 0)
      falls.forEach(({ chance, ways }, i) => {
        for (const way of ways) fit[way].chance *= (chance * all) / counts[i]
      })
    }
  const all = fit.reduce((sum, { chance }) => sum + chance, 0)
  return fit.map(({ way, chance }) => ({ way, chance: chance / all }))
}

/**
 * A few plays' ways, their chances made to fit (`fitted`). How a reset falls in none of them is
 * played as well, where it counts: as the likeliest that asks for it, up to there.
 */
function* fittedWays(
  play: ReturnType<typeof resetPlays>,
  ways: CountedWay[]
): Generator<undefined, CountedWay[]> {
  for (;;) {
    const resets = fallsOf(ways)
    const fit = fitted(ways, resets)
    let missing = { chance: WAYS_LEFT, key: '', pick: 0, as: ways[0].way }
    for (const [key, falls] of resets) {
      const asking = falls.flatMap(({ ways }) => ways.map((way) => fit[way]))
      const all = asking.reduce((sum, { chance }) => sum + chance, 0)
      falls.forEach((fall, pick) => {
        const chance = all * fall.chance
        if (fall.ways.length || chance <= missing.chance) return
        const as = asking.reduce((a, b) => (b.chance > a.chance ? b : a)).way
        missing = { chance, key, pick, as }
      })
    }
    const { key, pick, as } = missing
    if (!key || ways.length >= RESET_WAYS) return fit
    yield
    const at = as.asked.findIndex((reset) => resetKey(reset) === key)
    const way = play(({ chances }, { length }) =>
      length < at ? as.picks[length] : length > at ? likeliest(chances) : pick
    )
    ways = [...ways, { way, chance: missing.chance }]
  }
}
