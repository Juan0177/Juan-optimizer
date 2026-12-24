import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type {
  KqmMains,
  KqmMainValues,
  KqmPiece,
  KqmRolls,
  KqmSets,
} from './pieces.js'
import { kqmFourStarPieces, kqmStatValues, slotMains } from './pieces.js'
import type { KqmProblem, KqmScore } from './problem.js'
import { betterScore, scoreAt, UNMADE } from './problem.js'
import { refineRollVector, refineTierCrossPiece } from './refineRolls.js'
import type { PlannedRolls, RollPlan } from './rollMoves.js'
import type { PieceRoom } from './rollRoom.js'
import { mostTogether, mostWithin } from './rollRoom.js'
import type { KqmTier } from './standards.js'
import { kqmRollValue } from './standards.js'
import type { PieceSpec, TierPacker } from './tierPacking.js'
import {
  pieceRolls,
  pieceSpecs,
  pieceSplit,
  SUBSTAT_INDEX,
  tierStats,
  withRandomRolls,
} from './tierPacking.js'
import type { TierParts } from './tierParts.js'
import { tierParts } from './tierParts.js'
import { createTryList } from './tries.js'

/** A tier's rolls on these main stats, as counts of each wanted substat */
export interface TierPlan extends RollPlan {
  specs: readonly PieceSpec[]
  /**
   * Lays the counts on pieces, where a roll is worth the same on each. Absent (a 4★ set, random
   * rolls on stats the build reads): the counts are about right, for a 4★ set in fifths of a roll.
   */
  packer?: TierPacker
}

type PiecesOf = Pick<
  TierPlan,
  'specs' | 'packer' | 'most' | 'limits' | 'budget' | 'fits' | 'least'
> & { unit: number }

/** Pieces worked out, per tier: what they hold hangs on the main stats and the wanted substats */
const piecesKept = new WeakMap<KqmTier, Map<string, PiecesOf>>()
const PIECES_KEPT = 1024

/** A tier's plans for these sets, one per main stats */
export function tierPlanner(
  problem: KqmProblem,
  sets: KqmSets,
  mainValues: KqmMainValues,
  tier: KqmTier
): (mains: KqmMains) => TierPlan {
  const stats = tierStats(problem, tier)
  const { wantedIndices: rows, wantedMask } = stats
  const keys = rows.map((j) => allSubstatKeys[j])
  const columns = keys.map((k) => problem.columnOf(k))
  const values = keys.map((k) => kqmRollValue(k, problem.standard))
  const four = kqmFourStarPieces(sets, mainValues)
  let known = piecesKept.get(tier)
  if (!known) piecesKept.set(tier, (known = new Map()))
  const piecesOf = (mains: KqmMains) => {
    const id = `${wantedMask}|${four}|${mains.off}|${slotMains(mains)}`
    let own = known.get(id)
    if (!own) {
      if (known.size >= PIECES_KEPT) known.clear()
      own = holdRolls(tierParts(tier, stats, sets, mains, mainValues), rows)
      known.set(id, own)
    }
    return own
  }
  return (mains) => {
    const pieces = piecesOf(mains)
    const { least, unit } = pieces
    const steps = unit === 1 ? values : values.map((value) => value * unit)
    const baseStats = statsWithoutRolls(problem, sets, mains, mainValues)
    least?.forEach((rolls, k) => {
      if (columns[k] >= 0) baseStats[columns[k]] += rolls * steps[k]
    })
    return { ...pieces, problem, mains, baseStats, columns, rows, steps }
  }
}

const statsWithoutRolls = (
  problem: KqmProblem,
  sets: KqmSets,
  mains: KqmMains,
  mainValues: KqmMainValues
) =>
  problem.statsOf(
    kqmStatValues(
      { sets, mains, rolls: {}, standard: problem.standard },
      mainValues
    )
  )

/** Of a 5★ roll: a 4★ piece's is 4 of them */
const FIFTH = 0.2

/** The most that many rolls of a substat are worth: on the pieces whose rolls count most first */
function mostWorth(
  pieces: readonly Required<PieceRoom>[],
  k: number,
  most: number
) {
  let left = most
  let sum = 0
  const byWorth = [...pieces].sort((a, b) => b.worth - a.worth)
  for (const { eligible, lines, rolls, worth } of byWorth) {
    if (!((eligible >> k) & 1)) continue
    const here = Math.min(left, rolls - Math.max(0, lines - 1))
    sum += here * worth
    left -= here
  }
  return sum
}

/** What these pieces hold of the wanted substats (`allSubstatKeys` places) */
function holdRolls(
  { specs, uniform, mixed, allPacker, placed: { bounds } }: TierParts,
  wanted: readonly number[]
): PiecesOf {
  const small = Math.min(...specs.map((spec) => spec.scale))
  const unit = specs.every((spec) => spec.scale === small) ? small : FIFTH
  const held = specs.map((spec) => {
    const eligible = wanted.reduce(
      (bits, j, k) =>
        spec.eligible.includes(allSubstatKeys[j]) ? bits | (1 << k) : bits,
      0
    )
    const here = wanted.filter((_, k) => (eligible >> k) & 1).length
    const { minLines, rolls } = pieceSplit(spec, here)
    return { eligible, lines: minLines, rolls, worth: spec.scale / unit }
  })
  const together = mostTogether(held, wanted.length)
  const least = bounds?.lo.map((rolls) => Math.round((rolls * small) / unit))
  const most = !bounds
    ? together
    : mostWithin(
        together,
        least!,
        bounds.hi.map((rolls, k) => mostWorth(held, k, rolls))
      )
  const packer = uniform && !mixed ? allPacker : undefined
  if (!most)
    return {
      specs,
      unit,
      most: new Float64Array(together.length),
      limits: wanted.map(() => 0),
      budget: 0,
      fits: () => false,
    }
  const whole = new Int32Array(wanted.length)
  const all = most[most.length - 1]
  const budget = Math.floor(all + 1e-9)
  return {
    specs,
    unit,
    most,
    limits: wanted.map((_, k) => Math.floor(most[1 << k] + 1e-9)),
    budget,
    ...(least && { least }),
    ...(packer && {
      packer,
      fits: !bounds
        ? packer.isPackable
        : (counts) => {
            for (let k = 0; k < whole.length; k++)
              whole[k] = counts[k] + bounds.lo[k]
            return packer.isPackable(whole)
          },
    }),
  }
}

/**
 * A plan's build, its rolls exchanged until no exchange helps; undefined where its pieces differ
 * (`TierPlan.packer`)
 */
export function finishTierPlan(
  { plan, counts: placed, stats, score }: PlannedRolls<TierPlan>,
  sets: KqmSets,
  mainValues: KqmMainValues
) {
  const { problem, mains, packer, specs, columns, steps, least } = plan
  if (!packer) return undefined
  const baseStats = least
    ? statsWithoutRolls(problem, sets, mains, mainValues)
    : plan.baseStats
  const counts = least ? placed.map((rolls, k) => rolls + least[k]) : placed
  if (counts.length > 1)
    refineRollVector(
      problem,
      baseStats,
      stats,
      counts,
      columns,
      steps,
      packer.maxRolls,
      packer.isPackable,
      score
    )
  const layout = packer.buildLayout(counts)
  const sum = new Float64Array(allSubstatKeys.length)
  const one = new Float64Array(allSubstatKeys.length)
  layout.forEach((piece, i) => {
    pieceRolls(piece, specs[i], one, true)
    for (let j = 0; j < sum.length; j++) sum[j] += one[j]
  })
  const own = new Float64Array(baseStats)
  const rolls: KqmRolls = {}
  allSubstatKeys.forEach((k, j) => {
    if (sum[j] <= 1e-12) return
    rolls[k] = sum[j]
    const column = problem.columnOf(k)
    if (column >= 0) own[column] += sum[j] * kqmRollValue(k, problem.standard)
  })
  return {
    rolls,
    score: scoreAt(problem, own),
    mains,
    layout: withRandomRolls(layout, specs),
  }
}

/**
 * Pieces whose rolls are exchanged until no exchange helps: each rarity's among its own, where a
 * roll is worth the same on every piece
 */
function refineOnPieces(
  problem: KqmProblem,
  { specs, mixed, idx5, idx4, packer5, packer4, placed, allPacker }: TierParts,
  wanted: readonly number[],
  baseStats: Float64Array,
  /** A piece's rolls of a substat to start from */
  rollsOf: (piece: number, substat: number) => number
): KqmPiece[] {
  const parts =
    mixed && packer4
      ? [
          { packer: packer5, at: idx5 },
          { packer: packer4, at: idx4 },
        ]
      : [{ packer: allPacker, at: specs.map((_, i) => i) }]
  const size = wanted.length
  const counts = new Int32Array(size * parts.length)
  const own = parts.map((_, p) => counts.subarray(p * size, (p + 1) * size))
  parts.forEach(({ at }, p) => {
    for (const i of at)
      wanted.forEach((j, k) => {
        own[p][k] += Math.round(rollsOf(i, j) / specs[i].scale)
      })
  })
  const columns = parts.flatMap(() =>
    wanted.map((j) => problem.columnOf(allSubstatKeys[j]))
  )
  const steps = parts.flatMap(({ at }) =>
    wanted.map(
      (j) =>
        kqmRollValue(allSubstatKeys[j], problem.standard) * specs[at[0]].scale
    )
  )
  const stats = new Float64Array(baseStats)
  columns.forEach((column, k) => {
    if (column >= 0) stats[column] += counts[k] * steps[k]
  })
  refineRollVector(
    problem,
    baseStats,
    stats,
    counts,
    columns,
    steps,
    parts.flatMap(({ packer }) => Array.from(packer.maxRolls)),
    parts.length === 1
      ? allPacker.isPackable
      : () =>
          placed.fits(own[0], own[1]) &&
          parts.every(({ packer }, p) => packer.isPackable(own[p])),
    scoreAt(problem, stats),
    size
  )
  const layout: KqmPiece[] = []
  parts.forEach(({ packer, at }, p) => {
    packer.buildLayout(own[p]).forEach((piece, n) => {
      layout[at[n]] = piece
    })
  })
  return layout
}

/**
 * A tier's rolls for these sets and main stats, piece by piece so that every piece is one the
 * game can make: greedily the wanted line or upgrade (on a piece's wanted line) that helps most,
 * the requirements first; then refined across pieces via roll-vector 1-for-1 and 2-for-2 exchanges
 * (uniform 5★ tiers) or cross-piece swaps (4★ / spill tiers).
 */
export function placeTierRolls(
  problem: KqmProblem,
  sets: KqmSets,
  mains: KqmMains,
  mainValues: KqmMainValues,
  tier: KqmTier,
  refine: boolean,
  pairwise = true
): {
  rolls: KqmRolls
  score: KqmScore
  mains: KqmMains
  layout: KqmPiece[]
  /** Whether it holds Custom's set wanted rolls (always without them) */
  feasible: boolean
} {
  const n = allSubstatKeys.length
  const value = allSubstatKeys.map((k) => kqmRollValue(k, problem.standard))
  const column = allSubstatKeys.map((k) => problem.columnOf(k))
  const tierWanted = tierStats(problem, tier)
  const { wanted, wantedIndices, lo, hi } = tierWanted
  const specs = pieceSpecs(
    sets,
    mains,
    mainValues,
    tier,
    new Set(wantedIndices.map((j) => allSubstatKeys[j]))
  )
  const layout: KqmPiece[] = specs.map(() => ({ lines: [], ups: {} }))
  const current = specs.map((spec, i) =>
    pieceRolls(layout[i], spec, new Float64Array(n))
  )
  const baseStats = problem.statsOf(
    kqmStatValues(
      { sets, mains, rolls: {}, standard: problem.standard },
      mainValues
    )
  )
  const stats = new Float64Array(baseStats)
  const shift = (from: Float64Array, to: Float64Array) => {
    for (let j = 0; j < n; j++) {
      const c = column[j]
      if (c >= 0 && to[j] !== from[j]) stats[c] += (to[j] - from[j]) * value[j]
    }
  }
  for (const piece of current) shift(new Float64Array(n), piece)
  let score = scoreAt(problem, stats)
  const trial = new Float64Array(n)
  const setPiece = (i: number, piece: KqmPiece, settled = false) => {
    pieceRolls(piece, specs[i], trial, settled)
    shift(current[i], trial)
    current[i].set(trial)
    layout[i] = piece
  }
  const upsUsed = layout.map(() => 0)
  const randomLines = specs.map((spec) => 4 - spec.lines)
  const eligibleIdx = specs.map((spec) =>
    spec.eligible.map((k) => SUBSTAT_INDEX[k])
  )
  const split = specs.map((spec, i) =>
    pieceSplit(spec, eligibleIdx[i].filter((e) => wanted[e]).length)
  )
  // (the stats random rolls keep off: those the build reads, and Custom's limited ones)
  const kept = specs.map((spec) =>
    allSubstatKeys.map((k) => !!spec.read?.has(k))
  )
  const hasLine = layout.map(() => new Uint8Array(n))
  // When all random lines stay on unread stats, a wanted line scores just like an upgrade.
  const direct = specs.map(
    (spec, i) =>
      !tier.limits &&
      (randomLines[i] > 0 || spec.randomUps === 0) &&
      eligibleIdx[i].filter((j) => column[j] < 0).length >= randomLines[i] &&
      eligibleIdx[i].every((j) => column[j] < 0 || wanted[j])
  )
  const lineTrial = new Float64Array(n)
  const lineKey = (i: number, j: number) => {
    let mask = 0
    if (randomLines[i] > 0)
      for (const e of eligibleIdx[i])
        if (kept[i][e] && !hasLine[i][e] && e !== j) mask |= 1 << e
    const m = specs[i].eligible.length - layout[i].lines.length
    return (
      (((((mask * 16 + j) * 16 + m) * 8 + specs[i].randomUps) * 8 +
        randomLines[i]) *
        2 +
        (specs[i].scale === 1 ? 0 : 1)) *
      2
    )
  }
  const upKey = (i: number, j: number) =>
    (j * 2 + (specs[i].scale === 1 ? 0 : 1)) * 2 + 1
  // (each stat's wanted rolls so far: Custom's limits hold them between its least and most)
  const placed = new Int32Array(n)
  /** Scores of the round's tries, by what they score as */
  const scored = new Map<number, KqmScore>()
  const list = createTryList(problem.tries, (key, total, deficit) =>
    scored.set(key, { total, deficit })
  )
  for (;;) {
    let options: { i: number; j: number; up: boolean; key: number }[] = []
    let short = false
    scored.clear()
    list.from(stats)
    const consider = (i: number, j: number, up: boolean) => {
      if (placed[j] >= hi[j]) return
      // (while a stat is short of its least, only such stats)
      if (placed[j] < lo[j]) {
        if (!short) options = []
        short = true
      } else if (short) return
      const single = up || direct[i]
      const key = single ? upKey(i, j) : lineKey(i, j)
      options.push({ i, j, up, key })
      if (scored.has(key)) return
      scored.set(key, UNMADE)
      if (single) {
        if (column[j] >= 0)
          list.set(j, stats[column[j]] + specs[i].scale * value[j])
      } else {
        const piece = layout[i]
        pieceRolls(
          { lines: [...piece.lines, allSubstatKeys[j]], ups: piece.ups },
          specs[i],
          lineTrial
        )
        for (let k = 0; k < n; k++)
          if (column[k] >= 0 && lineTrial[k] !== current[i][k])
            list.set(
              k,
              stats[column[k]] + (lineTrial[k] - current[i][k]) * value[k]
            )
      }
      list.add(key)
    }
    // (the fewest wanted lines first, then upgrades on them, or with Custom's split more lines)
    for (let i = 0; i < layout.length; i++)
      if (layout[i].lines.length < split[i].minLines)
        for (const j of eligibleIdx[i])
          if (wanted[j] && !hasLine[i][j]) consider(i, j, false)
    if (!options.length)
      for (let i = 0; i < layout.length; i++) {
        const { minLines, maxLines, rolls } = split[i]
        const lines = layout[i].lines.length
        if (lines + upsUsed[i] >= rolls) continue
        if (lines < maxLines)
          for (const j of eligibleIdx[i])
            if (wanted[j] && !hasLine[i][j]) consider(i, j, false)
        if (upsUsed[i] < rolls - minLines)
          for (const k of layout[i].lines) consider(i, SUBSTAT_INDEX[k], true)
      }
    list.finish()
    let best = options[0]
    if (!best) break
    for (const option of options)
      if (betterScore(scored.get(option.key)!, scored.get(best.key)!))
        best = option
    const { i, j, up } = best
    const k = allSubstatKeys[j]
    const piece = layout[i]
    if (up) piece.ups[k] = (piece.ups[k] ?? 0) + 1
    else piece.lines.push(k)
    if (direct[i]) {
      const c = column[j]
      const next = (1 + (piece.ups[k] ?? 0)) * specs[i].scale
      if (c >= 0) stats[c] += (next - current[i][j]) * value[j]
      current[i][j] = next
    } else setPiece(i, piece)
    if (up) upsUsed[i]++
    else hasLine[i][j] = 1
    placed[j]++
    score = scored.get(best.key)!
  }
  // (with limits, a layout that missed a stat's least or left wanted rolls unplaced is none)
  const feasible =
    !tierWanted.limitedMask ||
    (wantedIndices.every((j) => placed[j] >= lo[j]) &&
      split.every(({ minLines, maxLines, rolls }, i) => {
        const lines = layout[i].lines.length
        return (
          lines >= minLines && lines <= maxLines && lines + upsUsed[i] === rolls
        )
      }))
  // Settle unplaced lines/upgrades before refinement so every piece matches `kqmTierRolls`
  for (let i = 0; i < layout.length; i++) setPiece(i, layout[i], true)
  score = scoreAt(problem, stats)

  if (refine && feasible) {
    const parts = tierParts(tier, tierWanted, sets, mains, mainValues)
    if (parts.uniform) {
      const packed = refineOnPieces(
        problem,
        parts,
        wantedIndices,
        baseStats,
        (i, j) => current[i][j]
      )
      packed.forEach((piece, i) => setPiece(i, piece, true))
      score = scoreAt(problem, stats)
    } else {
      score = refineTierCrossPiece(
        problem,
        specs,
        layout,
        current,
        stats,
        column,
        value,
        wanted,
        score,
        tierWanted.limitedMask ? { lo, hi } : undefined,
        pairwise
      )
    }
  }
  const rolls: KqmRolls = {}
  allSubstatKeys.forEach((k, j) => {
    const total = current.reduce((a, piece) => a + piece[j], 0)
    if (total > 1e-12) rolls[k] = total
  })
  return {
    rolls,
    score,
    mains,
    layout: withRandomRolls(layout, specs),
    feasible,
  }
}
