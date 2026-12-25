import type { SubstatKey } from '@genshin-optimizer/gi/consts'
import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type { KqmFormulaAnalysis } from './analyzeQuick.js'
import { canBeat, NEG_INF } from './exactCrit.js'
import type { KqmPiece, KqmRolls } from './pieces.js'
import type { KqmProblem, KqmScore } from './problem.js'
import { betterScore, scoreAt } from './problem.js'
import type { PieceSpec } from './tierPacking.js'
import {
  pieceRolls,
  pieceSplit,
  randomShares,
  SUBSTAT_INDEX,
} from './tierPacking.js'

/**
 * The nodes the spill search visits at most: past them it keeps the best layout found (never worse
 * than its warm start, the refined greedy one). A build reading 8 or more substats leaves it
 * 60-80 pieces a slot, ~10^9 combinations with little to prune: a Casual Full run took minutes,
 * every solve stopping even at 2M nodes; 10K costs about as much as the rest of the run.
 */
export const SPILL_NODES = 10_000

/**
 * What a piece's rolls come to at most, over every way it can split its wanted ones: the upgrades
 * among them (`ups`), a wanted line's random ones (`lineUps`), such a line with everything on it
 * (`line`), and the random rolls of a stat without a line (`shareOf`: of a stat that Custom's
 * limits hold, only where every other stat it keeps has a line)
 */
function mostOf(spec: PieceSpec, wantedMask: number) {
  const isWanted = (k: SubstatKey) => !!(wantedMask & (1 << SUBSTAT_INDEX[k]))
  const isHeld = (k: SubstatKey) => !!spec.limited?.has(k)
  const wanted = spec.eligible.filter(isWanted)
  const kept = spec.eligible.filter((k) => isWanted(k) || spec.read?.has(k))
  const free = kept.filter((k) => !isHeld(k)).length
  const { minLines, maxLines, rolls } = pieceSplit(spec, wanted.length)
  const most = { ups: 0, lineUps: 0, line: 0, free: 0, held: 0 }
  for (let lines = minLines; lines <= maxLines; lines++) {
    const ups = rolls - lines
    const over = (stats: number) =>
      randomShares(
        4 - lines,
        spec.wantedUps + spec.randomUps - ups,
        spec.eligible.length - kept.length,
        stats
      )
    const { lineUps, read } = over(Math.max(1, free - lines))
    most.ups = Math.max(most.ups, ups)
    most.lineUps = Math.max(most.lineUps, lineUps)
    if (lines) most.line = Math.max(most.line, 1 + lineUps + ups)
    most.free = Math.max(most.free, read)
    if (free <= lines)
      most.held = Math.max(most.held, over(kept.length - lines).read)
  }
  const shareOf = (k: SubstatKey) => (isHeld(k) ? most.held : most.free)
  return { ...most, kept, shareOf, wanted }
}

/**
 * Pieces whose random rolls stay off the stats the build reads, and that hold at least as much of
 * each as any of these (`stats`: with the random rolls' shares; `values`: what a wanted roll adds).
 * A stat gets its share of a piece's random rolls or a wanted line, not both, and needs a line for
 * every `1 + ups` of its wanted rolls: each of them is worth that much less.
 */
function withoutSpill(
  specs: readonly PieceSpec[],
  wantedMask: number,
  baseStats: Float64Array,
  columns: readonly number[],
  rollVals: readonly number[],
  limitedMask: number
) {
  const stats = new Float64Array(baseStats)
  const line = { free: 0, held: 0 }
  let ups = 0
  for (const spec of specs) {
    const most = mostOf(spec, wantedMask)
    for (const k of most.kept) {
      const c = columns[SUBSTAT_INDEX[k]]
      if (c >= 0)
        stats[c] += most.shareOf(k) * spec.scale * rollVals[SUBSTAT_INDEX[k]]
    }
    line.free = Math.max(line.free, 1 + most.lineUps - most.free)
    line.held = Math.max(line.held, 1 + most.lineUps - most.held)
    ups = Math.max(ups, most.ups)
  }
  const worth = (added: number) =>
    added > 1 ? added : 1 - (1 - added) / (1 + ups)
  const [free, held] = [worth(line.free), worth(line.held)]
  const values = rollVals.map(
    (v, j) => v * ((limitedMask >> j) & 1 ? held : free)
  )
  return { stats, values }
}

/** Exact piece-by-piece B&B fallback when random lines spill onto read stats (`share.read > 0`). */
export function solveSpillTierExact(
  problem: KqmProblem,
  specs: readonly PieceSpec[],
  baseStats: Float64Array,
  rollVals: readonly number[],
  wantedMask: number,
  analysis: KqmFormulaAnalysis | undefined,
  getWarm: () => { layout: KqmPiece[]; score: KqmScore } | undefined,
  limits: { lo: Int32Array; hi: Int32Array; limitedMask: number },
  /** Whether pieces without such rolls could beat `cutoff` (`withoutSpill`) */
  reaches: (stats: Float64Array, values: readonly number[]) => boolean,
  cutoff?: KqmScore,
  nodeBudget = SPILL_NODES
): KqmPiece[] | undefined {
  const n = allSubstatKeys.length
  const P = specs.length
  const col = allSubstatKeys.map((k) => problem.columnOf(k))
  const monotone = analysis?.monotone ?? false

  const pieceMaxRoll: Float64Array[] = specs.map((spec) => {
    const arr = new Float64Array(n)
    const { kept, line, shareOf, wanted } = mostOf(spec, wantedMask)
    for (const k of kept) arr[SUBSTAT_INDEX[k]] = shareOf(k) * spec.scale
    for (const k of wanted)
      arr[SUBSTAT_INDEX[k]] = Math.max(line, shareOf(k)) * spec.scale
    return arr
  })
  const sufMaxRoll: Float64Array[] = Array.from(
    { length: P + 1 },
    () => new Float64Array(n)
  )
  for (let i = P - 1; i >= 0; i--)
    for (let j = 0; j < n; j++)
      sufMaxRoll[i][j] = sufMaxRoll[i + 1][j] + pieceMaxRoll[i][j]

  const stats = new Float64Array(baseStats)
  const ubStats = new Float64Array(baseStats.length)
  /** Whether the pieces from the `i`th on could still beat `score`, each stat at its most */
  const canStillBeat = (i: number, score: KqmScore) => {
    ubStats.set(stats)
    const suf = sufMaxRoll[i]
    for (let j = 0; j < n; j++)
      if (col[j] >= 0 && suf[j] > 0) ubStats[col[j]] += suf[j] * rollVals[j]
    return canBeat(scoreAt(problem, ubStats), score)
  }
  if (cutoff && monotone) {
    if (!canStillBeat(0, cutoff)) return undefined
    const most = withoutSpill(
      specs,
      wantedMask,
      baseStats,
      col,
      rollVals,
      limits.limitedMask
    )
    if (!reaches(most.stats, most.values)) return undefined
  }

  const warm = getWarm()
  const warmKept = !!warm && (!cutoff || betterScore(warm.score, cutoff))
  let incumbent = warmKept ? warm!.score : (cutoff ?? NEG_INF)
  let bestLayout: KqmPiece[] | undefined = warmKept ? warm!.layout : undefined
  // (each stat's wanted rolls so far: Custom's limits hold them between their least and most)
  const placed = new Int32Array(n)
  const count = (piece: KqmPiece, sign: number) => {
    for (const k of piece.lines)
      placed[SUBSTAT_INDEX[k]] += sign * (1 + (piece.ups[k] ?? 0))
  }
  const over = () => {
    for (let j = 0; j < n; j++) if (placed[j] > limits.hi[j]) return true
    return false
  }
  const under = () => {
    for (let j = 0; j < n; j++) if (placed[j] < limits.lo[j]) return true
    return false
  }

  const curLayout: KqmPiece[] = new Array(P)

  const genPieces = (spec: PieceSpec): KqmPiece[] => {
    const elig = spec.eligible.filter(
      (k) => wantedMask & (1 << SUBSTAT_INDEX[k])
    )
    const { minLines, maxLines, rolls } = pieceSplit(spec, elig.length)
    const out: KqmPiece[] = []
    const lines: SubstatKey[] = []
    const upCounts = new Int32Array(4)
    let L = 0
    let U = 0
    const genUps = (idx: number, rem: number) => {
      if (idx === L - 1) {
        upCounts[idx] = rem
        const ups: KqmRolls = {}
        for (let t = 0; t < L; t++)
          if (upCounts[t] > 0) ups[lines[t]] = upCounts[t]
        out.push({ lines: [...lines], ups })
        return
      }
      for (let u = 0; u <= rem; u++) {
        upCounts[idx] = u
        genUps(idx + 1, rem - u)
      }
    }
    const genLines = (start: number) => {
      if (lines.length === L) {
        if (L === 0) out.push({ lines: [], ups: {} })
        else genUps(0, U)
        return
      }
      for (let i = start; i <= elig.length - (L - lines.length); i++) {
        lines.push(elig[i])
        genLines(i + 1)
        lines.pop()
      }
    }
    for (L = minLines; L <= maxLines; L++) {
      U = rolls - L
      genLines(0)
    }
    return out
  }

  /** Each slot's pieces, and what each adds to the stats read */
  const options = specs.map((spec) =>
    genPieces(spec).map((piece) => {
      const rolls = pieceRolls(piece, spec, new Float64Array(n), true)
      const adds = new Float64Array(n)
      for (let j = 0; j < n; j++)
        if (col[j] >= 0) adds[j] = rolls[j] * rollVals[j]
      return { piece, adds }
    })
  )
  const readAt = allSubstatKeys.map((_, j) => j).filter((j) => col[j] >= 0)
  let nodes = 0
  let stopped = false
  const dfs = (i: number) => {
    if (stopped) return
    if (++nodes > nodeBudget) {
      stopped = true
      return
    }
    if (limits.limitedMask && over()) return
    if (i === P) {
      if (limits.limitedMask && under()) return
      const s = scoreAt(problem, stats)
      if (betterScore(s, incumbent)) {
        incumbent = s
        bestLayout = curLayout.map((p) => ({
          lines: [...p.lines],
          ups: { ...p.ups },
        }))
      }
      return
    }
    if (monotone && !canStillBeat(i, incumbent)) return
    const before = readAt.map((j) => stats[col[j]])
    for (const { piece, adds } of options[i]) {
      curLayout[i] = piece
      for (let r = 0; r < readAt.length; r++)
        stats[col[readAt[r]]] = before[r] + adds[readAt[r]]
      count(piece, 1)
      dfs(i + 1)
      count(piece, -1)
    }
    for (let r = 0; r < readAt.length; r++) stats[col[readAt[r]]] = before[r]
  }
  dfs(0)
  return bestLayout ?? (stopped ? warm?.layout : undefined)
}
