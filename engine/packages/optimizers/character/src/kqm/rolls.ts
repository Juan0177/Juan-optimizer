import type { SubstatKey } from '@genshin-optimizer/gi/consts'
import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type {
  KqmMains,
  KqmMainValues,
  KqmPiece,
  KqmRolls,
  KqmSets,
} from './pieces.js'
import {
  fourStarSlots,
  KQM_FOUR_STAR_ROLLS_LESS,
  KQM_FOUR_STAR_SCALE,
  kqmFourStarPieces,
  kqmRarity,
  kqmRollCaps,
  kqmStatValues,
  OFF_SLOTS,
  slotMains,
} from './pieces.js'
import type { KqmProblem, KqmScore } from './problem.js'
import { betterScore, scoreAt } from './problem.js'
import type { KqmStandard, KqmTier } from './standards.js'
import { KQM_SUBSTAT_ROLLS, kqmRollValue, kqmTier } from './standards.js'

/**
 * The free rolls for these sets and main stats: greedily, the requirements first, then each
 * roll where it adds most; then single rolls moved while that helps.
 */
export function placeRolls(
  problem: KqmProblem,
  sets: KqmSets,
  given: KqmMains,
  mainValues: KqmMainValues,
  refine = true
): {
  rolls: KqmRolls
  score: KqmScore
  mains: KqmMains
  layout?: KqmPiece[]
} {
  const rarity = kqmRarity(sets, mainValues)
  // four 4★ pieces: each slot tried as the one 5★ off-piece, the best kept
  if (rarity.four >= 4 && !given.off) {
    let best: ReturnType<typeof placeRolls> | undefined
    for (const off of OFF_SLOTS) {
      const found = placeRolls(
        problem,
        sets,
        { ...given, off },
        mainValues,
        refine
      )
      if (!best || betterScore(found.score, best.score)) best = found
    }
    return best!
  }
  const tier = kqmTier(problem.standard)
  if (tier)
    return placeTierRolls(problem, sets, given, mainValues, tier, refine)
  const mains = given
  const budget = rarity.rolls
  const subRoll = (key: SubstatKey) => KQM_SUBSTAT_ROLLS[key] * rarity.subScale
  const caps = kqmRollCaps(mains)
  const subs = allSubstatKeys.filter(
    (k) => caps[k] > 0 && problem.scales.has(k)
  )
  const rolls: KqmRolls = {}
  // the stats as the formulas read them (an array, changed in place: see `KqmProblem.valuesAt`)
  const stats = problem.statsOf(
    kqmStatValues({ sets, mains, rolls }, mainValues)
  )
  const column: Partial<Record<SubstatKey, number>> = {}
  for (const k of allSubstatKeys) column[k] = problem.columnOf(k)
  let score = scoreAt(problem, stats)

  const add = (k: SubstatKey, n: number) => {
    // (a stat nothing reads changes nothing)
    const j = column[k]!
    if (j >= 0) stats[j] += n * subRoll(k)
    rolls[k] = (rolls[k] ?? 0) + n
  }
  for (let i = 0; i < budget; i++) {
    let best: SubstatKey | undefined
    let bestScore: KqmScore | undefined
    for (const k of subs) {
      if ((rolls[k] ?? 0) >= caps[k]) continue
      add(k, 1)
      const s = scoreAt(problem, stats)
      add(k, -1)
      if (!bestScore || betterScore(s, bestScore)) (best = k), (bestScore = s)
    }
    if (!best || !bestScore) break
    add(best, 1)
    score = bestScore
  }
  // a roll moved from one substat to another, while one helps
  for (let iter = 0; refine && iter < 40; iter++) {
    let move: [SubstatKey, SubstatKey] | undefined
    let moveScore = score
    for (const a of subs) {
      if (!(rolls[a] ?? 0)) continue
      for (const b of subs) {
        if (a === b || (rolls[b] ?? 0) >= caps[b]) continue
        add(a, -1)
        add(b, 1)
        const s = scoreAt(problem, stats)
        add(b, -1)
        add(a, 1)
        if (betterScore(s, moveScore)) (move = [a, b]), (moveScore = s)
      }
    }
    if (!move) break
    add(move[0], -1)
    add(move[1], 1)
    score = moveScore
  }
  // KQMS requires all the distributed rolls, including harmless filler when useful stats cap out.
  let remaining =
    budget - Object.values(rolls).reduce((sum, n) => sum + (n ?? 0), 0)
  for (const key of allSubstatKeys) {
    if (!remaining) break
    const count = Math.min(remaining, caps[key] - (rolls[key] ?? 0))
    if (count > 0) {
      add(key, count)
      remaining -= count
    }
  }
  score = scoreAt(problem, stats)
  for (const k of Object.keys(rolls) as SubstatKey[])
    if (!rolls[k]) delete rolls[k]
  return { rolls, score, mains }
}

/** A tier's piece as the search sees it: what it can roll, how many upgrades, its scale */
interface PieceSpec {
  /** The substats it can have (not its main stat), in `allSubstatKeys` order */
  eligible: SubstatKey[]
  /** Its lines on wanted stats */
  lines: number
  /** Upgrades landing on its wanted lines, and on any line at even odds */
  wantedUps: number
  randomUps: number
  /** 0.8 for a 4★ piece */
  scale: number
  /** Pieces with the same `kind` and the same lines are interchangeable */
  kind: string
  /** The stats the build reads (its random lines go on the others); absent: none known */
  read?: ReadonlySet<SubstatKey>
}

function pieceSpecs(
  sets: KqmSets,
  mains: KqmMains,
  mainValues: KqmMainValues,
  tier: KqmTier,
  read?: ReadonlySet<SubstatKey>
): PieceSpec[] {
  const four = fourStarSlots(kqmFourStarPieces(sets, mainValues), mains)
  return slotMains(mains).map((main, i) => {
    // a 4★ piece: 2 fewer upgrades (the random ones first), its rolls 0.8 of a 5★ one's
    const ups = tier.pieceRolls - 4 - (four[i] ? KQM_FOUR_STAR_ROLLS_LESS : 0)
    const wantedUps = Math.min(tier.pieces?.[i].ups ?? tier.ups, ups)
    const eligible = allSubstatKeys.filter((k) => k !== main)
    return {
      eligible,
      lines: tier.pieces?.[i].lines ?? tier.lines,
      wantedUps,
      randomUps: ups - wantedUps,
      scale: four[i] ? KQM_FOUR_STAR_SCALE : 1,
      kind: `${eligible.length < allSubstatKeys.length ? main : '-'}|${four[i]}`,
      read,
    }
  })
}

/**
 * A piece's random lines and upgrades, as a share of each stat that is not one of its wanted lines
 * (`unread`: on a stat the build does not read; `read`: on one it does, only for the lines too
 * few unread stats leave over), and the random upgrades on each wanted line (none while it has a
 * random line: its random upgrades go there)
 */
function randomShares(
  randomLines: number,
  randomUps: number,
  unreadStats: number,
  readStats: number
) {
  const perRandom = randomLines > 0 ? 1 + randomUps / randomLines : 0
  const onUnread = Math.min(randomLines, unreadStats)
  return {
    unread: unreadStats > 0 ? (onUnread / unreadStats) * perRandom : 0,
    read:
      readStats > 0 ? ((randomLines - onUnread) / readStats) * perRandom : 0,
    lineUps: randomLines > 0 ? 0 : randomUps / 4,
  }
}

/**
 * A piece's rolls per substat (`allSubstatKeys` order, its scale applied): its wanted lines with
 * their upgrades, its random lines spread evenly over the substats the build does not read (over
 * the others only when too few are left), and its random upgrades on those random lines.
 * `settled`: wanted lines or upgrades left unplaced are random too (as the finished build has
 * them); while searching they count nothing yet.
 */
function pieceRolls(
  piece: KqmPiece,
  spec: PieceSpec,
  into: Float64Array,
  settled = false
) {
  into.fill(0)
  const placedUps = Object.values(piece.ups).reduce((a, n) => a + (n ?? 0), 0)
  const randomLines = settled ? 4 - piece.lines.length : 4 - spec.lines
  const randomUps = spec.randomUps + (settled ? spec.wantedUps - placedUps : 0)
  const isRead = (k: SubstatKey) => !!spec.read?.has(k)
  let unreadStats = 0
  let readStats = 0
  for (const k of spec.eligible)
    if (!piece.lines.includes(k)) {
      if (isRead(k)) readStats++
      else unreadStats++
    }
  const share = randomShares(randomLines, randomUps, unreadStats, readStats)
  for (const k of spec.eligible) {
    const j = SUBSTAT_INDEX[k]
    into[j] = piece.lines.includes(k)
      ? (1 + share.lineUps + (piece.ups[k] ?? 0)) * spec.scale
      : (isRead(k) ? share.read : share.unread) * spec.scale
  }
  return into
}

const SUBSTAT_INDEX = Object.fromEntries(
  allSubstatKeys.map((k, i) => [k, i])
) as Record<SubstatKey, number>

/** A tier's rolls per substat, from its pieces (see `KqmRolls`) */
export function kqmTierRolls(
  layout: readonly KqmPiece[],
  sets: KqmSets,
  mains: KqmMains,
  mainValues: KqmMainValues,
  standard: KqmStandard,
  /** The stats the build reads (its random rolls go on the others) */
  read?: ReadonlySet<SubstatKey>
): KqmRolls {
  const tier = kqmTier(standard)
  if (!tier) return {}
  const specs = pieceSpecs(sets, mains, mainValues, tier, read)
  const sum = new Float64Array(allSubstatKeys.length)
  const one = new Float64Array(allSubstatKeys.length)
  layout.forEach((piece, i) => {
    pieceRolls(piece, specs[i], one, true)
    for (let j = 0; j < sum.length; j++) sum[j] += one[j]
  })
  const rolls: KqmRolls = {}
  allSubstatKeys.forEach((k, j) => {
    if (sum[j] > 1e-12) rolls[k] = sum[j]
  })
  return rolls
}

/**
 * Of a tier's rolls, those it chose: each wanted line's roll and the upgrades placed on it (a 4★
 * piece's at 0.8). The rest are its random lines' and random upgrades'.
 */
export function kqmWantedRolls(
  layout: readonly KqmPiece[],
  sets: KqmSets,
  mains: KqmMains,
  mainValues: KqmMainValues,
  standard: KqmStandard
): KqmRolls {
  const tier = kqmTier(standard)
  if (!tier) return {}
  const specs = pieceSpecs(sets, mains, mainValues, tier)
  const rolls: KqmRolls = {}
  layout.forEach((piece, i) => {
    for (const k of piece.lines)
      rolls[k] = (rolls[k] ?? 0) + (1 + (piece.ups[k] ?? 0)) * specs[i].scale
  })
  return rolls
}

/**
 * A tier's rolls for these sets and main stats, piece by piece so that every piece is one the
 * game can make: greedily the wanted line or upgrade (on a piece's wanted line) that helps most,
 * the requirements first; then a wanted line swapped for another stat or an upgrade moved between
 * a piece's lines, while that helps. Only stats the formulas read are wanted.
 */
function placeTierRolls(
  problem: KqmProblem,
  sets: KqmSets,
  mains: KqmMains,
  mainValues: KqmMainValues,
  tier: KqmTier,
  refine: boolean
): {
  rolls: KqmRolls
  score: KqmScore
  mains: KqmMains
  layout: KqmPiece[]
} {
  const n = allSubstatKeys.length
  const value = allSubstatKeys.map((k) => kqmRollValue(k, problem.standard))
  const column = allSubstatKeys.map((k) => problem.columnOf(k))
  const wanted = allSubstatKeys.map(
    (k) => column[SUBSTAT_INDEX[k]] >= 0 && problem.scales.has(k)
  )
  const specs = pieceSpecs(
    sets,
    mains,
    mainValues,
    tier,
    new Set(allSubstatKeys.filter((_, j) => wanted[j]))
  )
  const layout: KqmPiece[] = specs.map(() => ({ lines: [], ups: {} }))
  const current = specs.map((spec, i) =>
    pieceRolls(layout[i], spec, new Float64Array(n))
  )
  const stats = problem.statsOf(
    kqmStatValues(
      { sets, mains, rolls: {}, standard: problem.standard },
      mainValues
    )
  )
  const shift = (from: Float64Array, to: Float64Array) => {
    for (let j = 0; j < n; j++) {
      const c = column[j]
      if (c >= 0 && to[j] !== from[j]) stats[c] += (to[j] - from[j]) * value[j]
    }
  }
  for (const piece of current) shift(new Float64Array(n), piece)
  let score = scoreAt(problem, stats)
  const trial = new Float64Array(n)
  /**
   * The score with piece `i` changed to `piece` (the stats left as they were). A change whose
   * stats were scored already in this step (`scored`: the same stat changes on another piece)
   * reuses that score.
   */
  const tryPiece = (
    i: number,
    piece: KqmPiece,
    scored: Map<string, KqmScore>
  ) => {
    pieceRolls(piece, specs[i], trial)
    let key = ''
    for (let j = 0; j < n; j++)
      if (column[j] >= 0)
        key += `${Math.round((trial[j] - current[i][j]) * 1e9)},`
    const known = scored.get(key)
    if (known) return known
    shift(current[i], trial)
    const s = scoreAt(problem, stats)
    shift(trial, current[i])
    scored.set(key, s)
    return s
  }
  const setPiece = (i: number, piece: KqmPiece, settled = false) => {
    pieceRolls(piece, specs[i], trial, settled)
    shift(current[i], trial)
    current[i].set(trial)
    layout[i] = piece
  }
  const upsOf = (piece: KqmPiece) =>
    Object.values(piece.ups).reduce((a, x) => a + (x ?? 0), 0)
  const signature = (i: number, withUps: boolean) =>
    `${specs[i].kind}|${layout[i].lines.join(',')}|${
      withUps ? JSON.stringify(layout[i].ups) : upsOf(layout[i])
    }`
  // greedily: a wanted line, or an upgrade on one. Each try changes the stats in place and back
  // (no new pieces: millions of tries a run); a change already scored in this step, the same one
  // on another piece, is not scored again.
  const readCols = allSubstatKeys.map((_, j) => wanted[j])
  const upsUsed = layout.map(() => 0)
  const randomLines = specs.map((spec) => 4 - spec.lines)
  const eligibleIdx = specs.map((spec) =>
    spec.eligible.map((k) => SUBSTAT_INDEX[k])
  )
  // (wanted lines are only ever on read stats: a piece's unread stats stay as many)
  const unreadOf = eligibleIdx.map(
    (idx) => idx.filter((e) => !wanted[e]).length
  )
  /** A wanted line's rolls before its own upgrades (its random upgrades only without random lines) */
  const perLine = specs.map(
    (spec, i) =>
      1 + randomShares(randomLines[i], spec.randomUps, unreadOf[i], 0).lineUps
  )
  const hasLine = layout.map(() => new Uint8Array(n))
  /** The random share of each read stat that is not a line, with `lines` wanted lines */
  const shareOf = (i: number, lines: number) =>
    randomShares(
      randomLines[i],
      specs[i].randomUps,
      unreadOf[i],
      specs[i].eligible.length - unreadOf[i] - lines
    ).read
  /** Adds (`sign` 1) or takes back (-1) a wanted line of stat `j` on piece `i` */
  const moveLine = (i: number, j: number, sign: number) => {
    const lines = layout[i].lines.length
    const before = shareOf(i, lines)
    const after = shareOf(i, lines + 1)
    const scale = specs[i].scale
    for (const e of eligibleIdx[i]) {
      if (!readCols[e] || hasLine[i][e]) continue
      const c = column[e]
      if (e === j) stats[c] += sign * (perLine[i] - before) * scale * value[e]
      else if (after !== before)
        stats[c] += sign * (after - before) * scale * value[e]
    }
  }
  /** A line try's key: the stat, and what decides its other stats' share on that piece */
  const lineKey = (i: number, j: number) => {
    let mask = 0
    if (randomLines[i] > 0)
      for (const e of eligibleIdx[i])
        if (readCols[e] && !hasLine[i][e] && e !== j) mask |= 1 << e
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
  for (;;) {
    let best: { i: number; j: number; up: boolean; score: KqmScore } | undefined
    const scored = new Map<number, KqmScore>()
    const consider = (i: number, j: number, up: boolean) => {
      const key = up ? upKey(i, j) : lineKey(i, j)
      let s = scored.get(key)
      if (!s) {
        const c = column[j]
        if (up) stats[c] += specs[i].scale * value[j]
        else moveLine(i, j, 1)
        s = scoreAt(problem, stats)
        if (up) stats[c] -= specs[i].scale * value[j]
        else moveLine(i, j, -1)
        scored.set(key, s)
      }
      if (!best || betterScore(s, best.score)) best = { i, j, up, score: s }
    }
    // (the wanted lines first, then their upgrades)
    for (let i = 0; i < layout.length; i++)
      if (layout[i].lines.length < specs[i].lines)
        for (const j of eligibleIdx[i])
          if (readCols[j] && !hasLine[i][j]) consider(i, j, false)
    if (!best)
      for (let i = 0; i < layout.length; i++)
        if (upsUsed[i] < specs[i].wantedUps)
          for (const k of layout[i].lines) consider(i, SUBSTAT_INDEX[k], true)
    if (!best) break
    const { i, j, up } = best
    const k = allSubstatKeys[j]
    const piece = layout[i]
    if (up)
      setPiece(i, {
        lines: piece.lines,
        ups: { ...piece.ups, [k]: (piece.ups[k] ?? 0) + 1 },
      })
    else setPiece(i, { lines: [...piece.lines, k], ups: piece.ups })
    if (up) upsUsed[i]++
    else hasLine[i][j] = 1
    score = best.score
  }
  // a wanted line swapped for another stat (its upgrades with it), or an upgrade moved
  for (let iter = 0; refine && iter < 40; iter++) {
    let best: { i: number; piece: KqmPiece; score: KqmScore } | undefined
    const seen = new Set<string>()
    const scored = new Map<string, KqmScore>()
    for (let i = 0; i < layout.length; i++) {
      const sig = signature(i, true)
      if (seen.has(sig)) continue
      seen.add(sig)
      const piece = layout[i]
      for (const a of piece.lines) {
        for (const b of specs[i].eligible) {
          if (!wanted[SUBSTAT_INDEX[b]] || piece.lines.includes(b)) continue
          const ups = { ...piece.ups }
          const moved = ups[a] ?? 0
          delete ups[a]
          if (moved) ups[b] = moved
          const c = { lines: piece.lines.map((k) => (k === a ? b : k)), ups }
          const s = tryPiece(i, c, scored)
          if (betterScore(s, best?.score ?? score))
            best = { i, piece: c, score: s }
        }
        if (!piece.ups[a]) continue
        for (const b of piece.lines) {
          if (b === a) continue
          const ups = { ...piece.ups, [a]: piece.ups[a]! - 1 }
          ups[b] = (ups[b] ?? 0) + 1
          if (!ups[a]) delete ups[a]
          const c = { lines: piece.lines, ups }
          const s = tryPiece(i, c, scored)
          if (betterScore(s, best?.score ?? score))
            best = { i, piece: c, score: s }
        }
      }
    }
    if (!best) break
    setPiece(best.i, best.piece)
    score = best.score
  }
  // what stayed unplaced (nothing more the build reads) is random, as the finished build has it
  for (let i = 0; i < layout.length; i++) setPiece(i, layout[i], true)
  score = scoreAt(problem, stats)
  const rolls: KqmRolls = {}
  allSubstatKeys.forEach((k, j) => {
    const total = current.reduce((a, piece) => a + piece[j], 0)
    if (total > 1e-12) rolls[k] = total
  })
  return { rolls, score, mains, layout }
}
