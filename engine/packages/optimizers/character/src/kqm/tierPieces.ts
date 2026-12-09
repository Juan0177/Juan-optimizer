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
  slotMains,
} from './pieces.js'
import type { KqmProblem } from './problem.js'
import type { KqmTier } from './standards.js'

export const SUBSTAT_INDEX = Object.fromEntries(
  allSubstatKeys.map((k, i) => [k, i])
) as Record<SubstatKey, number>

/** A tier's piece as the search sees it: what it can roll, how many upgrades, its scale */
export interface PieceSpec {
  /** The substats it can have (not its main stat), in `allSubstatKeys` order */
  eligible: SubstatKey[]
  /** Its lines on wanted stats (Custom: the most) */
  lines: number
  /**
   * Custom: the fewest lines on wanted stats (absent: `lines`), its wanted rolls the same with
   * fewer lines (each line fewer is an upgrade more on the others)
   */
  minLines?: number
  /** Upgrades landing on its wanted lines, and on any line at even odds */
  wantedUps: number
  randomUps: number
  /** 0.8 for a 4★ piece */
  scale: number
  /** Pieces with the same `kind` and the same lines are interchangeable */
  kind: string
  /** The stats the build reads (its random lines go on the others); absent: none known */
  read?: ReadonlySet<SubstatKey>
  /** Custom's stats with set wanted rolls: random rolls land on them only when no other stat can take them */
  limited?: ReadonlySet<SubstatKey>
  /** Its place in the set (flower 0 to circlet 4): which stats its random lines take */
  slot?: number
}

export function pieceSpecs(
  sets: KqmSets,
  mains: KqmMains,
  mainValues: KqmMainValues,
  tier: KqmTier,
  read?: ReadonlySet<SubstatKey>
): PieceSpec[] {
  const four = fourStarSlots(kqmFourStarPieces(sets, mainValues), mains)
  // (random rolls keep off a stat with set wanted rolls too, so that it gets just those)
  const limited = tier.limits
    ? new Set(Object.keys(tier.limits) as SubstatKey[])
    : undefined
  const avoid = limited ? new Set([...(read ?? []), ...limited]) : read
  return slotMains(mains).map((main, i) => {
    // a 4★ piece: 2 fewer upgrades (the random ones first), its rolls 0.8 of a 5★ one's
    const ups = tier.pieceRolls - 4 - (four[i] ? KQM_FOUR_STAR_ROLLS_LESS : 0)
    const shared = tier.pieces?.[i].lines ?? tier.lines
    const rolls = shared + Math.min(tier.pieces?.[i].ups ?? tier.ups, ups)
    // (Custom: any split the game makes; a line stays random below a whole piece, as 4 wanted
    // lines would take every upgrade)
    const lines = !tier.free
      ? shared
      : rolls >= 4 + ups
        ? 4
        : Math.min(3, rolls)
    const eligible = allSubstatKeys.filter((k) => k !== main)
    return {
      eligible,
      lines,
      ...(tier.free && { minLines: Math.max(Math.min(1, rolls), rolls - ups) }),
      wantedUps: rolls - lines,
      randomUps: ups - (rolls - lines),
      scale: four[i] ? KQM_FOUR_STAR_SCALE : 1,
      kind: `${eligible.length < allSubstatKeys.length ? main : '-'}|${four[i]}`,
      read: avoid,
      slot: i,
      ...(limited && { limited }),
    }
  })
}

/** Rolls a stat can have at most: more than any set of five pieces can hold */
const NO_LIMIT = 99

/**
 * The stats a tier's wanted lines and upgrades go on (`allSubstatKeys` indices): those the
 * formulas read, and with Custom's set wanted rolls also any stat that must get some, never one
 * that must get none; each one's least and most rolls (`lo`, `hi`, per substat)
 */
export function tierStats(problem: KqmProblem, tier: KqmTier) {
  const lo = new Int32Array(allSubstatKeys.length)
  const hi = new Int32Array(allSubstatKeys.length).fill(NO_LIMIT)
  const wanted = allSubstatKeys.map((k, j) => {
    const limit = tier.limits?.[k]
    lo[j] = limit?.min ?? 0
    hi[j] = limit?.max ?? NO_LIMIT
    const read = problem.columnOf(k) >= 0 && problem.scales.has(k)
    return (read || lo[j] > 0) && hi[j] > 0
  })
  const wantedIndices = allSubstatKeys.map((_, j) => j).filter((j) => wanted[j])
  const wantedMask = wantedIndices.reduce((mask, j) => mask | (1 << j), 0)
  const limitedMask = tier.limits
    ? allSubstatKeys.reduce(
        (mask, k, j) => (tier.limits![k] ? mask | (1 << j) : mask),
        0
      )
    : 0
  return { wanted, wantedIndices, wantedMask, lo, hi, limitedMask }
}

/** The bounds of the stats at `statIndices`, for `createTierPacker` (none without a limit) */
export const packerBounds = (
  stats: ReturnType<typeof tierStats>,
  statIndices: readonly number[]
) =>
  stats.limitedMask
    ? {
        lo: statIndices.map((j) => stats.lo[j]),
        hi: statIndices.map((j) => stats.hi[j]),
      }
    : undefined

/**
 * Custom's limits at the wanted stats' places (`statIndices`): for the packers (all pieces: both
 * ends; one rarity's pieces: the most alone, the least being both rarities' together), each
 * place's least, whether a mixed layout's rolls keep within them, and of flat stats counted with
 * their % ones (`flatDominatedBy`) those where neither has a limit
 */
export function placedLimits(
  limits: ReturnType<typeof tierStats>,
  statIndices: readonly number[]
) {
  const bounds = packerBounds(limits, statIndices)
  const lo = statIndices.map((j) => limits.lo[j])
  const hi = statIndices.map((j) => limits.hi[j])
  const limited = statIndices
    .map((j, k) => ((limits.limitedMask >> j) & 1 ? k : -1))
    .filter((k) => k >= 0)
  const isLimited = (k: SubstatKey) =>
    (limits.limitedMask >> SUBSTAT_INDEX[k]) & 1
  return {
    bounds,
    rarityBounds: bounds && {
      lo: new Int32Array(statIndices.length),
      hi: bounds.hi,
    },
    lo,
    fits: (r5: Int32Array, r4: Int32Array) =>
      limited.every((k) => r5[k] + r4[k] >= lo[k] && r5[k] + r4[k] <= hi[k]),
    freePairs: (pairs: Partial<Record<SubstatKey, SubstatKey>>) =>
      Object.fromEntries(
        Object.entries(pairs).filter(
          ([flat, pct]) =>
            !isLimited(flat as SubstatKey) && !isLimited(pct as SubstatKey)
        )
      ) as Partial<Record<SubstatKey, SubstatKey>>,
  }
}

/**
 * A piece's wanted lines (the fewest and most) and wanted rolls with `wantedHere` wanted stats it
 * can have: a line it cannot fill is random, the upgrades it would have had stay wanted; its random
 * lines need stats the build does not read (with fewer wanted lines it would have more wanted rolls
 * than its share), unless even its most wanted lines leave too few
 */
export function pieceSplit(spec: PieceSpec, wantedHere: number) {
  const fewest = spec.minLines ?? spec.lines
  if (!wantedHere || !spec.lines) return { minLines: 0, maxLines: 0, rolls: 0 }
  const filled = Math.min(fewest, wantedHere)
  const maxLines = Math.min(spec.lines, wantedHere)
  let unread = 0
  for (const k of spec.eligible) if (!spec.read?.has(k)) unread++
  return {
    minLines: Math.min(maxLines, Math.max(filled, 4 - unread)),
    maxLines,
    rolls: spec.lines + spec.wantedUps - (fewest - filled),
  }
}

/**
 * A piece's random lines and upgrades, as a share of each stat that is not one of its wanted lines
 * (`unread`: on a stat the build does not read; `read`: on one it does, only for the lines too
 * few unread stats leave over), and the random upgrades on each wanted line (none while it has a
 * random line: its random upgrades go there)
 */
export function randomShares(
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
 * the others only when too few are left), and its random upgrades on those random lines; settled
 * with enough such substats, each random line on one of them, as a piece the game makes.
 * `settled`: wanted lines or upgrades left unplaced are random too (as the finished build has
 * them); while searching they count nothing yet.
 */
export function pieceRolls(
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
  const isHeld = (k: SubstatKey) => !!spec.limited?.has(k)
  let unreadStats = 0
  let readStats = 0
  let heldStats = 0
  for (const k of spec.eligible)
    if (!piece.lines.includes(k)) {
      if (!isRead(k)) unreadStats++
      else if (isHeld(k)) heldStats++
      else readStats++
    }
  if (settled && randomLines > 0 && unreadStats >= randomLines) {
    // (as the game makes it: each random line on a stat the build does not read and its random
    // upgrades on them, the set's pieces taking those stats in turn)
    const unread = spec.eligible.filter(
      (k) => !piece.lines.includes(k) && !isRead(k)
    )
    const slot = spec.slot ?? 0
    const start = (slot * randomLines) % unread.length
    const each = Math.floor(randomUps / randomLines)
    const more = randomUps % randomLines
    for (let t = 0; t < randomLines; t++) {
      const k = unread[(start + t) % unread.length]
      const ups = each + ((t + slot) % randomLines < more ? 1 : 0)
      into[SUBSTAT_INDEX[k]] = (1 + ups) * spec.scale
    }
    for (const k of piece.lines)
      into[SUBSTAT_INDEX[k]] = (1 + (piece.ups[k] ?? 0)) * spec.scale
    return into
  }
  // (a line must be some stat: one with set wanted rolls only when no other is left)
  const onHeld = readStats === 0
  const share = randomShares(
    randomLines,
    randomUps,
    unreadStats,
    onHeld ? heldStats : readStats
  )
  for (const k of spec.eligible) {
    const j = SUBSTAT_INDEX[k]
    into[j] = piece.lines.includes(k)
      ? (1 + share.lineUps + (piece.ups[k] ?? 0)) * spec.scale
      : (!isRead(k) ? share.unread : isHeld(k) === onHeld ? share.read : 0) *
        spec.scale
  }
  return into
}

/** A finished layout's pieces with their random rolls (`KqmPiece.random`) */
export function withRandomRolls(
  layout: readonly KqmPiece[],
  specs: readonly PieceSpec[]
): KqmPiece[] {
  const one = new Float64Array(allSubstatKeys.length)
  return layout.map((piece, i) => {
    pieceRolls(piece, specs[i], one, true)
    const random: KqmRolls = {}
    allSubstatKeys.forEach((k, j) => {
      const wanted = piece.lines.includes(k) ? 1 + (piece.ups[k] ?? 0) : 0
      // (a 4★ piece's rolls back to counts: 2.4 / 0.8 is 2.9999999999999996)
      const n = Math.round((one[j] / specs[i].scale - wanted) * 1e9) / 1e9
      if (n > 0) random[k] = n
    })
    return { lines: piece.lines, ups: piece.ups, random }
  })
}

/**
 * True when every piece has the same roll scale, zero random-line spill onto read stats, and zero
 * random upgrades on wanted lines (so each wanted line and upgrade adds one unit roll of `scale`).
 */
export function isUniformPieces(
  specs: readonly PieceSpec[],
  wantedMask: number
): boolean {
  if (!specs.length) return true
  const scale0 = specs[0].scale
  for (const spec of specs) {
    if (spec.scale !== scale0) return false
    let wantedElig = 0
    let readElig = 0
    let unreadElig = 0
    for (const k of spec.eligible) {
      if (wantedMask & (1 << SUBSTAT_INDEX[k])) wantedElig++
      if (spec.read?.has(k) || wantedMask & (1 << SUBSTAT_INDEX[k])) readElig++
      else unreadElig++
    }
    const { minLines, maxLines, rolls } = pieceSplit(spec, wantedElig)
    for (let L = minLines; L <= maxLines; L++) {
      const randomUps = spec.wantedUps + spec.randomUps - (rolls - L)
      const share = randomShares(4 - L, randomUps, unreadElig, readElig - L)
      if (share.read > 1e-12 || share.lineUps > 1e-12) return false
    }
  }
  return true
}
