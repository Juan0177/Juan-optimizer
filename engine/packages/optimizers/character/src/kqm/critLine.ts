import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type { KqmProblem, KqmScore } from './problem.js'
import { betterScore, DEFICIT_TOL } from './problem.js'
import type { KqmTries } from './tries.js'
import { TRIES } from './tries.js'

/*
 * CRIT splits of one build scored many at once: what a proof asks most. All that does not hang on
 * CRIT is worked out once for them.
 */

export interface CritOptim {
  crCol: number
  cdCol: number
  crStep: number
  cdStep: number
  maxCr: number
  maxCd: number
  concave: boolean
  /** Warm hint: last `rCr` that beat the incumbent, probed first to speed up passing boxes. */
  lastHitCr?: number
  /** The problem's code for CRIT splits, once it has some */
  tries?: KqmTries
  /** The ranges of splits that told the last box apart (`splitsCanBeat`) */
  ranges?: SplitRanges
}

/** Ranges of splits (by their rolls in CRIT Rate) that follow one another */
interface SplitRanges {
  from: number
  to: number
  /** Where the range that starts at a split ends */
  ends: Int32Array
}

/** Rolls of a line of splits: as many in CRIT Rate as `rCr`, the rest of `total` in CRIT DMG */
interface SplitLine {
  baseStats: Float64Array
  stats: Float64Array
  total: number
  loCr: number
  hiCr: number
}

const CR = allSubstatKeys.indexOf('critRate_') * TRIES
const CD = allSubstatKeys.indexOf('critDMG_') * TRIES
/** As many boxes a problem is asked about one split at a time before it has code of its own */
const BOXES = 400
const asked = new WeakMap<object, number>()

/** The problem's code for CRIT splits, once enough of them are asked for */
export function critTriesOf(
  problem: KqmProblem,
  crit: CritOptim
): KqmTries | undefined {
  const { graph } = problem
  if (crit.tries || !graph) return crit.tries
  const boxes = (asked.get(graph) ?? 0) + 1
  asked.set(graph, boxes)
  if (boxes >= BOXES) crit.tries = problem.critTries
  return crit.tries
}

const placer =
  (
    { values }: KqmTries,
    { crCol, cdCol, crStep, cdStep }: CritOptim,
    { baseStats, total }: SplitLine
  ) =>
  /** The `i`th try has the CRIT Rate of split `cr`, and the CRIT DMG of split `cd` */
  (i: number, cr: number, cd = cr) => {
    if (crCol >= 0) values[CR + i] = baseStats[crCol] + cr * crStep
    if (cdCol >= 0) values[CD + i] = baseStats[cdCol] + (total - cd) * cdStep
  }

/**
 * Whether a split can beat `best`, where more CRIT never lowers a score: the most CRIT Rate and the
 * most CRIT DMG of a range of splits bound all of it. The split that beat it last is tried first,
 * then the ranges that told the last box apart, all at once: boxes one after another are much alike.
 */
export function splitsCanBeat(
  tries: KqmTries,
  crit: CritOptim,
  line: SplitLine,
  best: KqmScore
): boolean {
  const { totals, deficits } = tries
  const { loCr, hiCr } = line
  const lessShort = best.deficit - DEFICIT_TOL
  const asShort = best.deficit + DEFICIT_TOL
  // (`canBeat`)
  const most = best.total + Math.abs(best.total) * 1e-13
  const beats = (i: number) =>
    deficits[i] < lessShort || (deficits[i] <= asShort && totals[i] > most)
  const place = placer(tries, crit, line)
  const hint = Math.max(
    loCr,
    Math.min(hiCr, crit.lastHitCr ?? (loCr + hiCr) >> 1)
  )
  tries.fix(line.stats)
  place(0, hint)
  place(1, hiCr, loCr)
  tries.score(2)
  if (beats(0)) {
    crit.lastHitCr = hint
    return true
  }
  if (!beats(1)) return false
  /** About how much a roll more adds to a range's bound */
  const aRoll = (totals[1] - totals[0]) / (hiCr - loCr)

  let open = rangesIn(crit.ranges, loCr, hiCr)
  const ends = new Int32Array(hiCr + 1)
  const bounds = new Float64Array(hiCr + 1)
  while (open.length) {
    const count = Math.min(TRIES, open.length / 2)
    for (let i = 0; i < count; i++) place(i, open[2 * i + 1], open[2 * i])
    tries.score(count)
    const next = open.slice(2 * count)
    for (let i = 0; i < count; i++) {
      const from = open[2 * i]
      const to = open[2 * i + 1]
      if (!beats(i)) {
        ends[from] = to
        bounds[from] = totals[i]
      } else if (from === to) {
        crit.lastHitCr = from
        return true
      } else {
        const mid = (from + to) >> 1
        next.push(from, mid, mid + 1, to)
      }
    }
    open = next
  }
  // (ranges that would still tell it apart as one are one the next time)
  let from = loCr
  for (;;) {
    const next = ends[from] + 1
    if (next > hiCr) break
    const to = ends[next]
    const bound = Math.max(
      bounds[from] + aRoll * (to - next + 1),
      bounds[next] + aRoll * (next - from)
    )
    if (bound < most) {
      ends[from] = to
      bounds[from] = bound
    } else from = next
  }
  crit.ranges = { from: loCr, to: hiCr, ends }
  return false
}

/** Ranges that cover all splits from `loCr` to `hiCr`, by these: one's first and last split, … */
function rangesIn(
  ranges: SplitRanges | undefined,
  loCr: number,
  hiCr: number
): number[] {
  const inside: number[] = []
  const add = (from: number, to: number) => {
    const first = Math.max(from, loCr)
    const last = Math.min(to, hiCr)
    if (first <= last) inside.push(first, last)
  }
  if (!ranges) {
    const quarter = Math.max(1, (hiCr - loCr + 4) >> 2)
    for (let from = loCr; from <= hiCr; from += quarter)
      add(from, from + quarter - 1)
    return inside
  }
  add(loCr, ranges.from - 1)
  for (let from = ranges.from; from <= ranges.to; from = ranges.ends[from] + 1)
    add(from, ranges.ends[from])
  add(ranges.to + 1, hiCr)
  return inside
}

/** The best split that is allowed (undefined: none, or none beats `best`) */
export function bestSplit(
  tries: KqmTries,
  crit: CritOptim,
  line: SplitLine,
  isAllowed?: (rCr: number) => boolean,
  best?: KqmScore
): { rCr: number; score: KqmScore } | undefined {
  if (best && !splitsCanBeat(tries, crit, line, best)) return undefined
  const { loCr, hiCr } = line
  const place = placer(tries, crit, line)
  const scores: (KqmScore & { rCr: number })[] = []
  tries.fix(line.stats)
  for (let from = loCr; from <= hiCr; from += TRIES) {
    const count = Math.min(TRIES, hiCr - from + 1)
    for (let i = 0; i < count; i++) place(i, from + i)
    tries.score(count)
    for (let i = 0; i < count; i++)
      scores.push({
        rCr: from + i,
        total: tries.totals[i],
        deficit: tries.deficits[i],
      })
  }
  for (;;) {
    const top = scores.reduce(
      (a, b, i) => (a < 0 || betterScore(b, scores[a]) ? i : a),
      -1
    )
    if (top < 0) return undefined
    const [{ rCr, ...score }] = scores.splice(top, 1)
    if (best && !betterScore(score, best)) return undefined
    if (isAllowed && !isAllowed(rCr)) continue
    crit.lastHitCr = rCr
    return { rCr, score }
  }
}
