import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type { KqmPiece } from './pieces.js'
import type { KqmProblem, KqmScore } from './problem.js'
import { betterScore, compareScores } from './problem.js'
import type { PieceSpec } from './tierPacking.js'
import { pieceRolls, pieceSplit, SUBSTAT_INDEX } from './tierPacking.js'
import { createTryList } from './tries.js'

/**
 * Refines an integer roll vector `counts` (KQMS or uniform tier) with unrestricted 1-for-1 and
 * 2-for-2 exchanges, escaping both single-piece routing traps and non-concave CR/CD vs EM saddles.
 */
export function refineRollVector(
  problem: KqmProblem,
  baseStats: Float64Array,
  stats: Float64Array,
  counts: Int32Array,
  columns: readonly number[],
  stepValues: readonly number[],
  maxRolls: ArrayLike<number>,
  /** Whether pieces can hold these rolls (absent: always) */
  isFeasible: ((counts: Int32Array) => boolean) | undefined,
  startScore: KqmScore,
  /** The substats of each part of `counts`: a rarity's pieces, whose rolls stay on them */
  size = counts.length
): KqmScore {
  const m = counts.length
  const { rows: columnOfRow } = problem.tries
  const rows = columns.map((c) => (c < 0 ? -1 : columnOfRow.indexOf(c)))
  let score = startScore
  let best = startScore
  /** The stats the best exchange gives up a roll of (`a`), and those it takes one more of (`b`) */
  let bestMove = -1
  const list = createTryList(problem.tries, (move, total, deficit) => {
    const own = { total, deficit }
    if (!betterScore(own, best)) return
    best = own
    bestMove = move
  })
  list.from(stats)
  const statOf = (k: number) => {
    let stat = baseStats[columns[k]]
    for (let at = k % size; at < m; at += size)
      stat += counts[at] * stepValues[at]
    return stat
  }
  /** Where the part `k` is in ends */
  const endOf = (k: number) => k - (k % size) + size
  /** An exchange as a number, and back (-1: none, of a second one) */
  const moveOf = (a1: number, a2: number, b1: number, b2: number) =>
    a1 | ((a2 + 1) << 5) | (b1 << 10) | ((b2 + 1) << 15)
  const change = (move: number, sign: number) => {
    const a2 = ((move >> 5) & 31) - 1
    const b2 = ((move >> 15) & 31) - 1
    counts[move & 31] -= sign
    counts[(move >> 10) & 31] += sign
    if (a2 >= 0) counts[a2] -= sign
    if (b2 >= 0) counts[b2] += sign
  }
  const exchange = (a1: number, a2: number, b1: number, b2: number) => {
    const move = moveOf(a1, a2, b1, b2)
    change(move, 1)
    const fits = !isFeasible || isFeasible(counts)
    if (fits)
      for (const k of [a1, a2, b1, b2])
        if (k >= 0 && rows[k] >= 0) list.set(rows[k], statOf(k))
    change(move, -1)
    if (fits) list.add(move)
  }
  /** The best exchange tried, made: whether there was one */
  const make = (): boolean => {
    list.finish()
    if (bestMove < 0) return false
    change(bestMove, 1)
    bestMove = -1
    score = best
    for (let k = 0; k < m; k++) {
      if (rows[k] < 0) continue
      stats[columns[k]] = statOf(k)
      list.keep(rows[k], stats[columns[k]])
    }
    return true
  }

  for (;;) {
    for (let a = 0; a < m; a++) {
      if (counts[a] <= 0) continue
      const end = endOf(a)
      for (let b = end - size; b < end; b++)
        if (b !== a && counts[b] < maxRolls[b]) exchange(a, -1, b, -1)
    }
    if (make()) continue

    // (as -1 CR, -1 CD, +2 EM, or +1 CR, +1 CD, -2 EM)
    for (let a1 = 0; a1 < m; a1++) {
      if (counts[a1] <= 0) continue
      for (let a2 = a1; a2 < m; a2++) {
        if (counts[a2] < (a1 === a2 ? 2 : 1)) continue
        const end1 = endOf(a1)
        const end2 = endOf(a2)
        for (let b1 = end1 - size; b1 < end1; b1++) {
          if (b1 === a1 || b1 === a2 || counts[b1] >= maxRolls[b1]) continue
          for (let b2 = Math.max(b1, end2 - size); b2 < end2; b2++) {
            if (b2 === a1 || b2 === a2) continue
            if (counts[b2] + (b1 === b2 ? 2 : 1) > maxRolls[b2]) continue
            exchange(a1, a2, b1, b2)
          }
        }
      }
    }
    if (make()) continue
    const dealt =
      size < m &&
      dealAnew(
        problem,
        baseStats,
        stats,
        counts,
        columns,
        stepValues,
        size,
        isFeasible,
        score
      )
    if (!dealt) return score
    score = best = dealt
    list.from(stats)
  }
}

/**
 * Two substats' rolls dealt anew between them on both rarities' pieces, however many move: a
 * requirement met with the other rarity's rolls may leave less over. The score, if one is better.
 */
function dealAnew(
  problem: KqmProblem,
  baseStats: Float64Array,
  stats: Float64Array,
  counts: Int32Array,
  columns: readonly number[],
  stepValues: readonly number[],
  size: number,
  isFeasible: ((counts: Int32Array) => boolean) | undefined,
  than: KqmScore
): KqmScore | undefined {
  const { rows } = problem.tries
  const deals: { k: number; l: number; first: number; second: number }[] = []
  const better: { deal: (typeof deals)[number]; score: KqmScore }[] = []
  const list = createTryList(problem.tries, (id, total, deficit) => {
    const score = { total, deficit }
    if (betterScore(score, than)) better.push({ deal: deals[id], score })
  })
  list.from(stats)
  const statOf = (k: number, first: number, second: number) =>
    baseStats[columns[k]] +
    first * stepValues[k] +
    second * stepValues[size + k]
  for (let k = 0; k < size; k++)
    for (let l = k + 1; l < size; l++) {
      if (columns[k] < 0 || columns[l] < 0) continue
      const firsts = counts[k] + counts[l]
      const seconds = counts[size + k] + counts[size + l]
      for (let first = 0; first <= firsts; first++)
        for (let second = 0; second <= seconds; second++) {
          list.set(rows.indexOf(columns[k]), statOf(k, first, second))
          list.set(
            rows.indexOf(columns[l]),
            statOf(l, firsts - first, seconds - second)
          )
          list.add(deals.push({ k, l, first, second }) - 1)
        }
    }
  list.finish()
  better.sort((a, b) => compareScores(a.score, b.score))
  for (const { deal, score } of better) {
    const { k, l, first, second } = deal
    const places = [k, l, size + k, size + l]
    const before = places.map((at) => counts[at])
    const after = [first, before[0] + before[1] - first, second]
    after.push(before[2] + before[3] - second)
    places.forEach((at, i) => {
      counts[at] = after[i]
    })
    if (!isFeasible || isFeasible(counts)) {
      stats[columns[k]] = statOf(k, after[0], after[2])
      stats[columns[l]] = statOf(l, after[1], after[3])
      return score
    }
    places.forEach((at, i) => {
      counts[at] = before[i]
    })
  }
  return undefined
}

/** Per substat: sums of whole rolls times these tell which rolls they are of */
const APART = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29].map(Math.sqrt)

/** A piece's place in the layout, and what it becomes */
type Swap = readonly [number, KqmPiece]

/**
 * Cross-piece refinement for non-uniform tiers (4★ sets or random-line spill onto read stats):
 * tries single-piece moves (including redistributing a swapped line's upgrades) and pairwise
 * cross-piece moves across all piece pairs until no move improves the score.
 */
export function refineTierCrossPiece(
  problem: KqmProblem,
  specs: readonly PieceSpec[],
  layout: KqmPiece[],
  current: Float64Array[],
  stats: Float64Array,
  column: readonly number[],
  value: readonly number[],
  wanted: readonly boolean[],
  startScore: KqmScore,
  /** Each stat's least and most wanted rolls (Custom's set ones): moves keep within them */
  limits?: { lo: ArrayLike<number>; hi: ArrayLike<number> },
  /** Set `false` for fast single-piece warm starts in exact mode (skips O(P^2 * |neigh|^2) pairs). */
  pairwise = true
): KqmScore {
  const n = allSubstatKeys.length
  const P = layout.length
  let score = startScore
  const trial = new Float64Array(n)
  // (each stat's wanted rolls, a line and its upgrades each: what the limits hold)
  const placed = new Int32Array(n)
  const count = (piece: KqmPiece, sign: number) => {
    for (const k of piece.lines)
      placed[SUBSTAT_INDEX[k]] += sign * (1 + (piece.ups[k] ?? 0))
  }
  for (const piece of layout) count(piece, 1)
  const fits = () => {
    if (!limits) return true
    for (let j = 0; j < n; j++)
      if (placed[j] < limits.lo[j] || placed[j] > limits.hi[j]) return false
    return true
  }
  /** Whether `layout` with these pieces swapped in keeps within the limits */
  const fitsWith = (swaps: readonly Swap[]) => {
    if (!limits) return true
    for (const [i, piece] of swaps) {
      count(layout[i], -1)
      count(piece, 1)
    }
    const ok = fits()
    for (const [i, piece] of swaps) {
      count(piece, -1)
      count(layout[i], 1)
    }
    return ok
  }

  const shift = (from: Float64Array, to: Float64Array) => {
    for (let j = 0; j < n; j++) {
      const c = column[j]
      if (c >= 0 && to[j] !== from[j]) stats[c] += (to[j] - from[j]) * value[j]
    }
  }
  const setPiece = (i: number, piece: KqmPiece) => {
    pieceRolls(piece, specs[i], trial, true)
    shift(current[i], trial)
    current[i].set(trial)
    count(layout[i], -1)
    count(piece, 1)
    layout[i] = piece
  }
  const split = specs.map((spec) =>
    pieceSplit(
      spec,
      spec.eligible.filter((k) => wanted[SUBSTAT_INDEX[k]]).length
    )
  )
  const neighborsOf = (i: number): KqmPiece[] => {
    const p = layout[i]
    const out: KqmPiece[] = []
    // (Custom's split: a line given up for upgrades on another, or an upgrade made a new line)
    for (const a of p.lines) {
      if (p.lines.length > split[i].minLines)
        for (const c of p.lines) {
          if (c === a) continue
          const ups = { ...p.ups, [c]: (p.ups[c] ?? 0) + 1 + (p.ups[a] ?? 0) }
          delete ups[a]
          out.push({ lines: p.lines.filter((k) => k !== a), ups })
        }
      if (p.lines.length < split[i].maxLines && p.ups[a])
        for (const b of specs[i].eligible) {
          if (!wanted[SUBSTAT_INDEX[b]] || p.lines.includes(b)) continue
          const ups = { ...p.ups, [a]: p.ups[a]! - 1 }
          if (!ups[a]) delete ups[a]
          out.push({
            lines: [...p.lines, b].sort(
              (x, y) => SUBSTAT_INDEX[x] - SUBSTAT_INDEX[y]
            ),
            ups,
          })
        }
    }
    for (const a of p.lines) {
      if (p.ups[a]) {
        for (const b of p.lines) {
          if (b === a) continue
          const ups = { ...p.ups, [a]: p.ups[a]! - 1 }
          ups[b] = (ups[b] ?? 0) + 1
          if (!ups[a]) delete ups[a]
          out.push({ lines: p.lines, ups })
        }
      }
      const moved = p.ups[a] ?? 0
      for (const b of specs[i].eligible) {
        if (!wanted[SUBSTAT_INDEX[b]] || p.lines.includes(b)) continue
        const newLines = p.lines.map((k) => (k === a ? b : k))
        {
          const ups = { ...p.ups }
          delete ups[a]
          if (moved) ups[b] = moved
          out.push({ lines: newLines, ups })
        }
        if (moved > 0) {
          for (const c of newLines) {
            if (c === b) continue
            const ups = { ...p.ups }
            delete ups[a]
            ups[c] = (ups[c] ?? 0) + moved
            out.push({ lines: newLines, ups })
          }
        }
      }
    }
    return out
  }

  /** What each stat becomes with a piece's rolls instead of those it has now */
  const rollsOf = (i: number, piece: KqmPiece) => {
    const change = pieceRolls(piece, specs[i], new Float64Array(n), true)
    for (let j = 0; j < n; j++)
      change[j] = column[j] < 0 ? 0 : (change[j] - current[i][j]) * value[j]
    return change
  }
  let swaps: Swap[][] = []
  let best = -1
  let bestScore = score
  const list = createTryList(problem.tries, (id, total, deficit) => {
    const own = { total, deficit }
    if (!betterScore(own, bestScore)) return
    best = id
    bestScore = own
  })
  /** The changes tried: another swap that comes to the same is no other build */
  const tried = new Set<number>()
  const sum = new Float64Array(n)
  const consider = (own: Swap[], ...changes: Float64Array[]) => {
    if (!fitsWith(own)) return
    let id = 0
    for (let j = 0; j < n; j++) {
      sum[j] = 0
      for (const by of changes) sum[j] += by[j]
      id += (sum[j] / value[j]) * APART[j]
    }
    id = Math.round(id * 1e9)
    if (tried.has(id)) return
    tried.add(id)
    for (let j = 0; j < n; j++)
      if (sum[j]) list.set(j, stats[column[j]] + sum[j])
    list.add(swaps.push(own) - 1)
  }
  /** The best swap considered, made: whether there was one */
  const make = (): boolean => {
    list.finish()
    const own = swaps[best]
    swaps = []
    tried.clear()
    best = -1
    if (!own) return false
    for (const [i, piece] of own) setPiece(i, piece)
    score = bestScore
    return true
  }

  for (;;) {
    list.from(stats)
    const near = layout.map((_, i) =>
      neighborsOf(i).map((piece) => ({ piece, change: rollsOf(i, piece) }))
    )
    near.forEach((pieces, i) => {
      for (const { piece, change } of pieces) consider([[i, piece]], change)
    })
    if (make()) continue
    if (!pairwise) return score
    for (let i = 0; i < P; i++)
      for (let j = i + 1; j < P; j++)
        for (const a of near[i])
          for (const b of near[j])
            consider(
              [
                [i, a.piece],
                [j, b.piece],
              ],
              a.change,
              b.change
            )
    if (!make()) return score
  }
}
