import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type { KqmPiece } from './pieces.js'
import type { KqmProblem, KqmScore } from './problem.js'
import { betterScore, scoreAt } from './problem.js'
import type { PieceSpec } from './tierPacking.js'
import { pieceRolls, pieceSplit, SUBSTAT_INDEX } from './tierPacking.js'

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
  isFeasible: (counts: Int32Array) => boolean,
  startScore: KqmScore
): KqmScore {
  const m = counts.length
  let score = startScore
  const add = (k: number, delta: number) => {
    counts[k] += delta
    const c = columns[k]
    if (c >= 0) stats[c] = baseStats[c] + counts[k] * stepValues[k]
  }

  for (;;) {
    // Pass 1: best 1-for-1 exchange
    let bestA = -1
    let bestB = -1
    let bestScore = score
    for (let a = 0; a < m; a++) {
      if (counts[a] <= 0) continue
      for (let b = 0; b < m; b++) {
        if (b === a || counts[b] >= maxRolls[b]) continue
        add(a, -1)
        add(b, 1)
        if (isFeasible(counts)) {
          const s = scoreAt(problem, stats)
          if (betterScore(s, bestScore)) {
            bestA = a
            bestB = b
            bestScore = s
          }
        }
        add(b, -1)
        add(a, 1)
      }
    }
    if (bestA >= 0) {
      add(bestA, -1)
      add(bestB, 1)
      score = bestScore
      continue
    }

    // Pass 2: best 2-for-2 exchange (e.g. -1 CR, -1 CD, +2 EM or +1 CR, +1 CD, -2 EM)
    let bA1 = -1
    let bA2 = -1
    let bB1 = -1
    let bB2 = -1
    bestScore = score
    for (let a1 = 0; a1 < m; a1++) {
      if (counts[a1] <= 0) continue
      for (let a2 = a1; a2 < m; a2++) {
        if (counts[a2] < (a1 === a2 ? 2 : 1)) continue
        for (let b1 = 0; b1 < m; b1++) {
          if (b1 === a1 || b1 === a2 || counts[b1] >= maxRolls[b1]) continue
          for (let b2 = b1; b2 < m; b2++) {
            if (b2 === a1 || b2 === a2) continue
            if (counts[b2] + (b1 === b2 ? 2 : 1) > maxRolls[b2]) continue
            add(a1, -1)
            add(a2, -1)
            add(b1, 1)
            add(b2, 1)
            if (isFeasible(counts)) {
              const s = scoreAt(problem, stats)
              if (betterScore(s, bestScore)) {
                bA1 = a1
                bA2 = a2
                bB1 = b1
                bB2 = b2
                bestScore = s
              }
            }
            add(b2, -1)
            add(b1, -1)
            add(a2, 1)
            add(a1, 1)
          }
        }
      }
    }
    if (bA1 >= 0) {
      add(bA1, -1)
      add(bA2, -1)
      add(bB1, 1)
      add(bB2, 1)
      score = bestScore
      continue
    }
    break
  }
  return score
}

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
  const trialI = new Float64Array(n)
  const trialJ = new Float64Array(n)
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
  const fitsWith = (swaps: readonly [number, KqmPiece][]) => {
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
    pieceRolls(piece, specs[i], trialI, true)
    shift(current[i], trialI)
    current[i].set(trialI)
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

  for (;;) {
    let bestSingle: { i: number; piece: KqmPiece; score: KqmScore } | undefined
    const neigh = layout.map((_, i) => neighborsOf(i))
    for (let i = 0; i < P; i++) {
      for (const cand of neigh[i]) {
        if (!fitsWith([[i, cand]])) continue
        pieceRolls(cand, specs[i], trialI, true)
        shift(current[i], trialI)
        const s = scoreAt(problem, stats)
        shift(trialI, current[i])
        if (betterScore(s, bestSingle?.score ?? score))
          bestSingle = { i, piece: cand, score: s }
      }
    }
    if (bestSingle) {
      setPiece(bestSingle.i, bestSingle.piece)
      score = bestSingle.score
      continue
    }
    if (!pairwise) break

    let bestPair:
      | { i: number; pi: KqmPiece; j: number; pj: KqmPiece; score: KqmScore }
      | undefined
    for (let i = 0; i < P; i++) {
      for (let j = i + 1; j < P; j++) {
        for (const ci of neigh[i]) {
          pieceRolls(ci, specs[i], trialI, true)
          shift(current[i], trialI)
          for (const cj of neigh[j]) {
            if (
              !fitsWith([
                [i, ci],
                [j, cj],
              ])
            )
              continue
            pieceRolls(cj, specs[j], trialJ, true)
            shift(current[j], trialJ)
            const s = scoreAt(problem, stats)
            shift(trialJ, current[j])
            if (betterScore(s, bestPair?.score ?? score))
              bestPair = { i, pi: ci, j, pj: cj, score: s }
          }
          shift(trialI, current[i])
        }
      }
    }
    if (bestPair) {
      setPiece(bestPair.i, bestPair.pi)
      setPiece(bestPair.j, bestPair.pj)
      score = bestPair.score
      continue
    }
    break
  }
  return score
}
