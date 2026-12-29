import type { RotationMove } from './rotationCandidate'

/*
 * What a climb expects of a change before it plays it: what its sort has gained so far, what it
 * mends of an unmet Energy need, and how much of what was promised came true
 */

/** What the climb is tuned by (measured on published teams: how soon it finds what) */
export const CLIMB = {
  /** The share of DPS a change has to promise to be worth a play… */
  least: 0.0002,
  /** …and one of the best this many times less: those are played before others are looked into */
  own: 8,
  /** Plans this far below the best one are looked into as well, every `others`th play */
  reach: 0.06,
  others: 4,
  /** What a plan looked into loses a play */
  tired: 0.0006,
  /** How far off a carried-over effect may be: at least, and by its size */
  carriedSpread: 0.004,
  carriedShare: 0.32,
  /** How far off what a loop did is for the same loop started from another visit */
  twin: 0.004,
  /** Changes put together do about this share of what they do alone */
  together: 0.8,
  /** What a rotation has to gain to be checked: less may well be its frames falling well */
  check: 0.0003,
  /** …once this many changes of the best were tried: till then its gains are put together */
  settled: 16,
  /** A gain above this is climbed from at once */
  sure: 0.02,
  /** What a start not climbed from yet may still gain, a share of its DPS, and how that fades */
  hope: 1,
  hopePlays: 15,
  fades: 0.8,
  /** This many starts are played before any change, the others one every `startEvery`th play */
  startsFirst: 30,
  startEvery: 3,
  /**
   * What a shape nothing was spent on may still gain (`linesInTurn`), a share of its best one's DPS,
   * how that fades with its plays, and the share of those that count once a climb goes on with other
   * builds
   */
  shapeHope: 0.15,
  shapePlays: 60,
  shapeFades: 0.5,
  shapeKept: 0.5,
  /** After this many plays half the starts are still climbed from; this few in the end… */
  startPlays: 60,
  fewest: 2,
  /** …and one more each time this many plays found nothing better by this share */
  stuck: 150,
  rise: 0.002,
  /** How much of what its unmet Energy needs cost a start may be mended */
  mended: 0.7,
  /** The best of this many starts are crossed: each with the main DPS's turn of the others */
  crossed: 5,
  /** How much further off an effect carried over from another start may be */
  far: 2,
  /** How many plays a sort's first guess counts as, and how fast old plays stop counting */
  guess: 8,
  forget: 0.985,
  /** What a change gains at first, on average, and how fast the average follows the plays */
  level: 0.01,
  follow: 0.02,
}

/**
 * What sorts of changes gain next to the average one, before any is played (measured on published
 * teams: 1 for the rest)
 */
const FIRST_GUESS: readonly [RegExp, number][] = [
  [/^main -D$/, 4],
  [/^(main Q|support -[ND])$/, 3],
  [/^((main|support) [+]N|main (N|words))$/, 2],
  [/^(join|support (N|words)|main [+]D)$/, 1.5],
  [/^(order|crossed)$/, 1.2],
  [/^(visit more|support ([+]E|E|-Q)|main (E|[+]E))$/, 0.6],
  [/^(main (group|CA)|support Q)$/, 0.4],
  [/^(turn|lead|combo|repeats|sooner|between)$/, 0.2],
  [/^(visit less|(main|support) ([+]CA|[+]Q|-E|-CA|-group)|main -Q)$/, 0.1],
]

/**
 * How much of a member's unmet Energy need sorts of changes to its visits mend at first: its Burst
 * every other rotation or left out, its Skill once more or sooner, whom it follows (0.02 for the
 * rest)
 */
const FIRST_MEND: readonly [RegExp, number][] = [
  [/ -?Q$/, 0.6],
  [/^(visit more|split)$/, 0.15],
  [/ [+]E$/, 0.1],
  [/^(order|join)$/, 0.08],
  [/ [+]?N$/, 0.05],
]

/** Promises are taken at their word until this much was promised, a share of DPS */
const PROMISED = 0.01

/** The gain to expect of a guess with a spread, losses counted as 0 */
export function expectedGain(gain: number, spread: number) {
  const z = gain / spread
  const density = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI)
  const t = 1 / (1 + 0.2316419 * Math.abs(z))
  // (the normal distribution's tail, Abramowitz and Stegun 26.2.17)
  const tail =
    density *
    t *
    (0.31938153 +
      t *
        (-0.356563782 +
          t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))))
  return spread * (z * (z > 0 ? 1 - tail : tail) + density)
}

/** How many plays the first guess at what mends an Energy need counts as */
const MEND_GUESS = 4

/** Plays of some changes, and what they gained next to the average then */
interface Gains {
  plays: number
  share: number
}

/**
 * What changes gain a play (losses counted as 0), recent ones counting more: all of them on
 * average, which falls as a climb nears its end, each sort next to that, and each member's at each
 * place next to its sort
 */
export class SortGains {
  private average = CLIMB.level
  private readonly gains = new Map<string, Gains>()
  /** What changes mend of an unmet Energy need, a share of what it costs */
  private readonly mends = new Map<string, Gains>()
  private near(key: string, guess: number) {
    const own = this.gains.get(key)
    return (
      ((own?.share ?? 0) + guess * CLIMB.guess) /
      ((own?.plays ?? 0) + CLIMB.guess)
    )
  }
  /** The gain to expect of one */
  of({ sort, place, short }: RotationMove) {
    const guess = FIRST_GUESS.find(([sorts]) => sorts.test(sort))?.[1] ?? 1
    const own = this.near(sort, guess)
    const gain =
      this.average * (place ? this.near(`${sort}|${place}`, own) : own)
    return short ? Math.max(gain, short * this.mended(sort)) : gain
  }
  private mended(sort: string) {
    const guess = FIRST_MEND.find(([sorts]) => sorts.test(sort))?.[1] ?? 0.02
    const own = this.mends.get(sort)
    return (
      ((own?.share ?? 0) + guess * MEND_GUESS) /
      ((own?.plays ?? 0) + MEND_GUESS)
    )
  }
  add({ sort, place, short }: RotationMove, gain: number) {
    const won = Math.max(0, gain)
    if (short) {
      // (what it did for a member short of Energy says little of what it does for others)
      const own = this.mends.get(sort) ?? { plays: 0, share: 0 }
      this.mends.set(sort, {
        plays: own.plays * CLIMB.forget + 1,
        share: own.share * CLIMB.forget + Math.min(1, won / short),
      })
      return
    }
    for (const key of place ? [sort, `${sort}|${place}`] : [sort]) {
      const own = this.gains.get(key) ?? { plays: 0, share: 0 }
      this.gains.set(key, {
        plays: own.plays * CLIMB.forget + 1,
        share: own.share * CLIMB.forget + won / this.average,
      })
    }
    this.average += (won - this.average) * CLIMB.follow
  }
}

/** Guesses are this far off until some were played, and that counts as so many plays */
const OFF = 0.006
const OFF_GUESS = 6
/** …one that is further off than this is no measure of the others */
const MOST_OFF = 0.08

/** How much of what changes promised came true, by why it was promised: recent ones count more */
export class Promises {
  private readonly made = new Map<
    string,
    { promised: number; came: number; plays: number; off: number }
  >()
  /** The share that comes true */
  kept(how: string) {
    const own = this.made.get(how)
    return ((own?.came ?? 0) + PROMISED) / ((own?.promised ?? 0) + PROMISED)
  }
  /** How far off the gains guessed are */
  off(how: string) {
    const own = this.made.get(how)
    return Math.sqrt(
      ((own?.off ?? 0) + OFF_GUESS * OFF ** 2) / ((own?.plays ?? 0) + OFF_GUESS)
    )
  }
  /** One played: what it promised (`expectedGain`), what it was guessed to gain, and what it did */
  add(how: string, promised: number, guess: number, gain: number) {
    const own = this.made.get(how) ?? { promised: 0, came: 0, plays: 0, off: 0 }
    this.made.set(how, {
      promised: own.promised * CLIMB.forget + promised,
      came: own.came * CLIMB.forget + Math.max(0, gain),
      plays: own.plays * CLIMB.forget + 1,
      off:
        own.off * CLIMB.forget +
        Math.min(MOST_OFF, Math.abs(gain - guess)) ** 2,
    })
  }
}
