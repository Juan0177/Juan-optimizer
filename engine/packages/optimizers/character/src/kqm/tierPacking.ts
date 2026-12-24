import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type { KqmPiece } from './pieces.js'
import type { PieceSpec } from './tierPieces.js'
import { pieceSplit, SUBSTAT_INDEX } from './tierPieces.js'

export type { PieceSpec } from './tierPieces.js'
export {
  isUniformPieces,
  packerBounds,
  pieceRolls,
  pieceSpecs,
  pieceSplit,
  placedLimits,
  randomShares,
  SUBSTAT_INDEX,
  tierStats,
  withRandomRolls,
} from './tierPieces.js'

/** More than five pieces hold of one stat; its tenth power (every substat's count) is still exact */
const COUNT_BASE = 32
const COUNTS_KEPT = 2048

const POPCOUNT = new Uint8Array(32)
for (let m = 0; m < 32; m++) {
  let c = 0
  for (let x = m; x; x &= x - 1) c++
  POPCOUNT[m] = c
}

// The mask order depends only on the piece count, even across different standards.
const PIECE_MASKS = Array.from({ length: 6 }, (_, P) => {
  const fullMask = (1 << P) - 1
  const subMasksByMask: Uint8Array[] = new Array(1 << P)
  for (let mask = 0; mask <= fullMask; mask++) {
    const list: number[] = []
    for (let sub = mask; sub > 0; sub = (sub - 1) & mask) list.push(sub)
    list.sort((a, b) => POPCOUNT[b] - POPCOUNT[a] || a - b)
    subMasksByMask[mask] = new Uint8Array(list)
  }

  const supersetsOf: Uint8Array[] = new Array(1 << P)
  for (let mask = 0; mask <= fullMask; mask++) {
    const list: number[] = []
    for (let s = mask; s <= fullMask; s++) if ((s & mask) === mask) list.push(s)
    supersetsOf[mask] = new Uint8Array(list)
  }

  return { subMasksByMask, supersetsOf }
})

/** Exact integer max-flow on a small bipartite graph: left supplies -> right capacities. */
function solveBipartiteFlow(
  leftCaps: readonly number[],
  rightCaps: readonly number[],
  adjMasks: readonly number[]
): number[][] {
  const nL = leftCaps.length
  const nR = rightCaps.length
  const total = nL + nR + 2
  const src = total - 2
  const snk = total - 1
  const cap: number[][] = Array.from({ length: total }, () =>
    new Array(total).fill(0)
  )
  const flow: number[][] = Array.from({ length: total }, () =>
    new Array(total).fill(0)
  )
  for (let l = 0; l < nL; l++) {
    cap[src][l] = leftCaps[l]
    const mask = adjMasks[l]
    for (let r = 0; r < nR; r++) {
      if ((mask >> r) & 1) cap[l][nL + r] = leftCaps[l]
    }
  }
  for (let r = 0; r < nR; r++) cap[nL + r][snk] = rightCaps[r]

  const parent = new Int32Array(total)
  const queue = new Int32Array(total)
  for (;;) {
    parent.fill(-1)
    parent[src] = src
    let head = 0
    let tail = 0
    queue[tail++] = src
    while (head < tail && parent[snk] === -1) {
      const u = queue[head++]
      for (let v = 0; v < total; v++) {
        if (parent[v] === -1 && cap[u][v] - flow[u][v] > 0) {
          parent[v] = u
          queue[tail++] = v
        }
      }
    }
    if (parent[snk] === -1) break
    let push = Number.POSITIVE_INFINITY
    for (let v = snk; v !== src; v = parent[v]) {
      const u = parent[v]
      push = Math.min(push, cap[u][v] - flow[u][v])
    }
    for (let v = snk; v !== src; v = parent[v]) {
      const u = parent[v]
      flow[u][v] += push
      flow[v][u] -= push
    }
  }
  return Array.from({ length: nL }, (_, l) =>
    Array.from({ length: nR }, (_, r) => flow[l][nL + r])
  )
}

export interface TierPacker {
  pieceCount: number
  statCount: number
  /** `allSubstatKeys` indices corresponding to positions `0..statCount-1` */
  statIndices: readonly number[]
  /** Each piece's most wanted lines */
  L: Int32Array
  /** Each piece's most upgrades on its wanted lines */
  U: Int32Array
  totalLines: number
  totalUps: number
  totalRolls: number
  /** `pieceCount`-bit eligibility mask per stat */
  eligMask: Int32Array
  eligCount: Int32Array
  maxRolls: Int32Array
  /** `capTotal[S] = sum_{i in S} (L[i] + U[i])` */
  capTotal: Int32Array
  capU: Int32Array
  /** Subsets `S` that strictly enclose at least one stat's `eligMask` */
  restrictedSubsets: readonly {
    subset: number
    statMask: number
    cap: number
  }[]
  minLinesTable: Uint8Array[]
  hasSingleLinePiece: boolean
  isPackable: (counts: Int32Array) => boolean
  buildLayout: (counts: Int32Array) => KqmPiece[]
}

/**
 * Exact feasibility oracle and layout constructor for `P` uniform artifact pieces (`1 <= P <= 5`).
 * A roll vector `counts` (summing to `totalRolls`) is realizable iff a binary line assignment
 * satisfies piece line counts and Hall's upgrade-capacity inequality over all `2^P` subsets
 * (Custom's pieces: any line count in their range, each line fewer an upgrade more, so a set of
 * pieces holds the upgrades of the stats only on it while its rolls left after its lines do).
 */
export function createTierPacker(
  specs: readonly PieceSpec[],
  statIndices: readonly number[],
  /** Each stat's least and most rolls (Custom's set wanted rolls; absent: none) */
  bounds?: { lo: ArrayLike<number>; hi: ArrayLike<number> }
): TierPacker {
  const P = specs.length
  const m = statIndices.length
  const fullMask = (1 << P) - 1
  const L = new Int32Array(P)
  const minLines = new Int32Array(P)
  const T = new Int32Array(P)
  const U = new Int32Array(P)
  const eligMask = new Int32Array(m)
  const eligCount = new Int32Array(m)

  for (let i = 0; i < P; i++) {
    let eligHere = 0
    for (let k = 0; k < m; k++) {
      if (specs[i].eligible.includes(allSubstatKeys[statIndices[k]])) {
        eligMask[k] |= 1 << i
        eligHere++
      }
    }
    const split = pieceSplit(specs[i], eligHere)
    L[i] = split.maxLines
    minLines[i] = split.minLines
    T[i] = split.rolls
    U[i] = split.rolls - split.minLines
  }
  const free = minLines.some((least, i) => least !== L[i])

  let totalLines = 0
  let totalMinLines = 0
  let totalUps = 0
  let totalRolls = 0
  let hasSingleLinePiece = false
  for (let i = 0; i < P; i++) {
    totalLines += L[i]
    totalMinLines += minLines[i]
    totalUps += U[i]
    totalRolls += T[i]
    if (minLines[i] === 1 && T[i] > 1) hasSingleLinePiece = true
  }

  const capU = new Int32Array(1 << P)
  const capTotal = new Int32Array(1 << P)
  for (let s = 1; s <= fullMask; s++) {
    const lsb = s & -s
    const bit = Math.clz32(lsb) ^ 31
    capU[s] = capU[s ^ lsb] + U[bit]
    capTotal[s] = capTotal[s ^ lsb] + T[bit]
  }

  const maxRolls = new Int32Array(m)
  const minLinesTable: Uint8Array[] = new Array(m)
  for (let k = 0; k < m; k++) {
    eligCount[k] = POPCOUNT[eligMask[k]]
    const caps: number[] = []
    for (let i = 0; i < P; i++) if ((eligMask[k] >> i) & 1) caps.push(1 + U[i])
    caps.sort((a, b) => b - a)
    const maxR = caps.reduce((a, b) => a + b, 0)
    maxRolls[k] = bounds ? Math.min(maxR, bounds.hi[k]) : maxR
    const tbl = new Uint8Array(maxR + 1)
    tbl[0] = 0
    let acc = 0
    let used = 0
    for (let r = 1; r <= maxR; r++) {
      while (acc < r) acc += caps[used++]
      tbl[r] = used
    }
    minLinesTable[k] = tbl
  }

  const { subMasksByMask, supersetsOf } = PIECE_MASKS[P]

  const restrictedSubsets: { subset: number; statMask: number; cap: number }[] =
    []
  for (let s = 1; s < fullMask; s++) {
    let sm = 0
    for (let k = 0; k < m; k++)
      if (eligMask[k] !== 0 && (eligMask[k] & ~s) === 0) sm |= 1 << k
    if (sm !== 0)
      restrictedSubsets.push({ subset: s, statMask: sm, cap: capTotal[s] })
  }

  // Reusable scratch buffers (zero allocations in `isPackable`)
  const groupA = new Int32Array(m)
  const groupB = new Int32Array(m)
  const sufMinL = new Int32Array(m + 1)
  const sufMaxL = new Int32Array(m + 1)
  const remL = new Int32Array(P)
  const usedU = new Int32Array(1 << P)
  const eligBCount = new Int32Array(P)
  const remEligA: Int32Array[] = Array.from(
    { length: m + 1 },
    () => new Int32Array(P)
  )
  const chosenMask = new Int32Array(m)
  // For `groupB` Hall check: count of `groupB` stats touching each subset `s`
  const bTouchCount = new Int32Array(1 << P)
  // Free split: lines so far per piece and per subset, and the 1-roll stats each piece takes
  const lineCount = new Int32Array(P)
  const lineSum = new Int32Array(1 << P)
  const bTake = new Int32Array(P)

  /** Upgrades of the stats only on each set of pieces fit in its rolls left after its lines */
  const upsFit = () => {
    for (let s = 1; s <= fullMask; s++)
      if (usedU[s] > capTotal[s] - lineSum[s]) return false
    return true
  }
  const placeLines = (mask: number, u: number, sign: number) => {
    for (let i = 0; i < P; i++) if ((mask >> i) & 1) lineCount[i] += sign
    for (let s = 1; s <= fullMask; s++) lineSum[s] += sign * POPCOUNT[s & mask]
    if (u > 0) {
      const sups = supersetsOf[mask]
      for (let q = 0; q < sups.length; q++) usedU[sups[q]] += sign * u
    }
  }
  /** The 1-roll stats a line each: piece `i` takes `bTake[i]`, as its fewest and most lines allow */
  const takeB = (i: number, left: number): boolean => {
    if (i === P) {
      if (left) return false
      for (let s = 1; s <= fullMask; s++) {
        let b = 0
        for (let t = 0; t < P; t++) if ((s >> t) & 1) b += bTake[t]
        if (b > bTouchCount[s] || b > capTotal[s] - lineSum[s] - usedU[s])
          return false
      }
      return true
    }
    const least = Math.max(0, minLines[i] - lineCount[i])
    const most = Math.min(L[i] - lineCount[i], eligBCount[i], left)
    for (let b = least; b <= most; b++) {
      bTake[i] = b
      if (takeB(i + 1, left - b)) return true
    }
    return false
  }
  const findFree = (counts: Int32Array, aLen: number, bLen: number) => {
    lineCount.fill(0)
    lineSum.fill(0)
    const dfs = (idx: number, lines: number): boolean => {
      if (idx === aLen) return takeB(0, bLen)
      if (
        lines + sufMinL[idx] + bLen > totalLines ||
        lines + sufMaxL[idx] + bLen < totalMinLines
      )
        return false
      let availMask = 0
      const remA = remEligA[idx]
      for (let i = 0; i < P; i++) {
        if (minLines[i] - lineCount[i] > remA[i] + eligBCount[i]) return false
        if (lineCount[i] < L[i]) availMask |= 1 << i
      }
      const k = groupA[idx]
      const r = counts[k]
      const candBase = eligMask[k] & availMask
      if (candBase === 0) return false
      const masks = subMasksByMask[candBase]
      for (let t = 0; t < masks.length; t++) {
        const mask = masks[t]
        const pc = POPCOUNT[mask]
        if (pc > r) continue
        placeLines(mask, r - pc, 1)
        if (upsFit() && dfs(idx + 1, lines + pc)) {
          chosenMask[k] = mask
          return true
        }
        placeLines(mask, r - pc, -1)
      }
      return false
    }
    return dfs(0, 0)
  }

  const findMasks = (counts: Int32Array, record: boolean): boolean => {
    let sum = 0
    let minL = 0
    let maxL = 0
    let aLen = 0
    let bLen = 0
    for (let k = 0; k < m; k++) {
      const r = counts[k]
      if (r < (bounds ? bounds.lo[k] : 0) || r > maxRolls[k]) return false
      sum += r
      if (r === 0) continue
      minL += minLinesTable[k][r]
      maxL += r < eligCount[k] ? r : eligCount[k]
      if (r >= 2) groupA[aLen++] = k
      else groupB[bLen++] = k
    }
    if (sum !== totalRolls) return false
    if (minL > totalLines || maxL < totalMinLines) return false
    for (let t = 0; t < restrictedSubsets.length; t++) {
      const { statMask, cap } = restrictedSubsets[t]
      let subSum = 0
      for (let k = 0; k < m; k++) if ((statMask >> k) & 1) subSum += counts[k]
      if (subSum > cap) return false
    }

    // Insertion-sort `groupA` by smallest `eligCount` then largest `counts` (most constrained first)
    for (let i = 1; i < aLen; i++) {
      const k = groupA[i]
      const ec = eligCount[k]
      const rc = counts[k]
      let j = i - 1
      while (
        j >= 0 &&
        (eligCount[groupA[j]] > ec ||
          (eligCount[groupA[j]] === ec && counts[groupA[j]] < rc))
      ) {
        groupA[j + 1] = groupA[j]
        j--
      }
      groupA[j + 1] = k
    }

    sufMinL[aLen] = 0
    sufMaxL[aLen] = 0
    for (let i = 0; i < P; i++) remEligA[aLen][i] = 0
    for (let idx = aLen - 1; idx >= 0; idx--) {
      const k = groupA[idx]
      const r = counts[k]
      sufMinL[idx] = sufMinL[idx + 1] + minLinesTable[k][r]
      sufMaxL[idx] = sufMaxL[idx + 1] + (r < eligCount[k] ? r : eligCount[k])
      const em = eligMask[k]
      for (let i = 0; i < P; i++)
        remEligA[idx][i] = remEligA[idx + 1][i] + ((em >> i) & 1)
    }

    eligBCount.fill(0)
    if (bLen > 0) {
      bTouchCount.fill(0)
      for (let t = 0; t < bLen; t++) {
        const em = eligMask[groupB[t]]
        for (let i = 0; i < P; i++) if ((em >> i) & 1) eligBCount[i]++
        for (let s = 1; s <= fullMask; s++) if (em & s) bTouchCount[s]++
      }
    }

    usedU.fill(0)
    if (record) chosenMask.fill(0)
    if (free) return findFree(counts, aLen, bLen)
    remL.set(L)

    const checkGroupB = (): boolean => {
      if (bLen === 0) {
        for (let i = 0; i < P; i++) if (remL[i] !== 0) return false
        return true
      }
      for (let s = 1; s <= fullMask; s++) {
        let demand = 0
        for (let i = 0; i < P; i++) if ((s >> i) & 1) demand += remL[i]
        if (demand > bTouchCount[s]) return false
      }
      return true
    }

    const dfs = (idx: number, needA: number): boolean => {
      if (idx === aLen) return needA === 0 && checkGroupB()
      if (needA < sufMinL[idx] || needA > sufMaxL[idx]) return false
      let availMask = 0
      const remA = remEligA[idx]
      for (let i = 0; i < P; i++) {
        if (remL[i] > remA[i] + eligBCount[i]) return false
        if (remL[i] > 0) availMask |= 1 << i
      }
      const k = groupA[idx]
      const r = counts[k]
      const candBase = eligMask[k] & availMask
      if (candBase === 0) return false
      const masks = subMasksByMask[candBase]
      const nextMin = sufMinL[idx + 1]
      const nextMax = sufMaxL[idx + 1]

      for (let t = 0; t < masks.length; t++) {
        const mask = masks[t]
        const pc = POPCOUNT[mask]
        if (pc > r) continue
        const nextNeed = needA - pc
        if (nextNeed < nextMin || nextNeed > nextMax) continue
        const u = r - pc
        if (u > capU[mask]) continue
        if (u > 0) {
          const sups = supersetsOf[mask]
          let ok = true
          for (let q = 0; q < sups.length; q++) {
            const s = sups[q]
            if (usedU[s] + u > capU[s]) {
              ok = false
              break
            }
          }
          if (!ok) continue
          for (let q = 0; q < sups.length; q++) usedU[sups[q]] += u
        }
        for (let i = 0; i < P; i++) if ((mask >> i) & 1) remL[i]--
        if (dfs(idx + 1, nextNeed)) {
          if (record) chosenMask[k] = mask
          return true
        }
        for (let i = 0; i < P; i++) if ((mask >> i) & 1) remL[i]++
        if (u > 0) {
          const sups = supersetsOf[mask]
          for (let q = 0; q < sups.length; q++) usedU[sups[q]] -= u
        }
      }
      return false
    }

    return dfs(0, totalLines - bLen)
  }

  /** Counts told so far, by their number in base `COUNT_BASE` (the exchanges ask for few others) */
  const known = new Map<number, boolean>()
  const isPackable = (counts: Int32Array) => {
    let id = 0
    for (let k = 0; k < m; k++) {
      if (counts[k] < 0 || counts[k] > maxRolls[k]) return false
      id = id * COUNT_BASE + counts[k]
    }
    let packable = known.get(id)
    if (packable === undefined) {
      packable = findMasks(counts, false)
      if (known.size >= COUNTS_KEPT) known.clear()
      known.set(id, packable)
    }
    return packable
  }

  const buildLayout = (counts: Int32Array): KqmPiece[] => {
    if (!findMasks(counts, true))
      throw new Error('Cannot pack infeasible tier roll vector')
    const pieces: KqmPiece[] = Array.from({ length: P }, () => ({
      lines: [],
      ups: {},
    }))

    // Place `groupA` lines and compute remaining line capacities for `groupB`
    const aStats: number[] = []
    const bStats: number[] = []
    for (let k = 0; k < m; k++) {
      if (counts[k] >= 2) aStats.push(k)
      else if (counts[k] === 1) bStats.push(k)
    }

    const pieceRemL = Array.from(L)
    const aUpCaps: number[] = []
    const aAdj: number[] = []
    for (const k of aStats) {
      const mask = chosenMask[k]
      aAdj.push(mask)
      aUpCaps.push(counts[k] - POPCOUNT[mask])
      for (let i = 0; i < P; i++) {
        if ((mask >> i) & 1) {
          pieces[i].lines.push(allSubstatKeys[statIndices[k]])
          pieceRemL[i]--
        }
      }
    }

    // Match `groupB` (1-roll stats) to remaining line slots via exact bipartite flow
    if (bStats.length > 0) {
      const bFlow = solveBipartiteFlow(
        bStats.map(() => 1),
        free ? Array.from(bTake) : pieceRemL,
        bStats.map((k) => eligMask[k])
      )
      bStats.forEach((k, idx) => {
        for (let i = 0; i < P; i++) {
          if (bFlow[idx][i] > 0)
            pieces[i].lines.push(allSubstatKeys[statIndices[k]])
        }
      })
    }

    // Distribute `groupA` upgrades to pieces via exact max-flow
    if (aStats.length > 0) {
      const uFlow = solveBipartiteFlow(
        aUpCaps,
        pieces.map((p, i) => T[i] - p.lines.length),
        aAdj
      )
      aStats.forEach((k, idx) => {
        const key = allSubstatKeys[statIndices[k]]
        for (let i = 0; i < P; i++) {
          const u = uFlow[idx][i]
          if (u > 0) pieces[i].ups[key] = u
        }
      })
    }

    for (const p of pieces)
      p.lines.sort((a, b) => SUBSTAT_INDEX[a] - SUBSTAT_INDEX[b])
    return pieces
  }

  return {
    pieceCount: P,
    statCount: m,
    statIndices,
    L,
    U,
    totalLines,
    totalUps,
    totalRolls,
    eligMask,
    eligCount,
    maxRolls,
    capTotal,
    capU,
    restrictedSubsets,
    minLinesTable,
    hasSingleLinePiece,
    isPackable,
    buildLayout,
  }
}
