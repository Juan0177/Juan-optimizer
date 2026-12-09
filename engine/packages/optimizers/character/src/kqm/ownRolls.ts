import type {
  KqmOwnRolls,
  MainStatKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import {
  allSubstatKeys,
  artifactSandsStatKeys,
  kqmLimitMax,
  kqmOwnRollsMax,
} from '@genshin-optimizer/gi/consts'
import type { KqmPiece, KqmRolls } from './pieces.js'

/** A piece for Custom's rolls: the substats it can have (not its main stat), its upgrades */
export interface OwnPiece {
  eligible: readonly SubstatKey[]
  ups: number
}

const LINES = 4

/**
 * Each substat's rolls on each piece, every piece one the game can make (at most 4 lines, its
 * upgrades on its own lines); none when they do not fit
 */
export function packOwnRolls(
  pieces: readonly OwnPiece[],
  counts: KqmRolls
): KqmRolls[] | undefined {
  const stats = allSubstatKeys.filter((k) => (counts[k] ?? 0) > 0)
  const m = stats.length
  const P = pieces.length
  const need = stats.map((k) => Math.round(counts[k]!))
  const elig = pieces.map((p) =>
    stats.reduce(
      (mask, k, j) => (p.eligible.includes(k) ? mask | (1 << j) : mask),
      0
    )
  )
  const ups = pieces.map((p) => p.ups)
  const statCap = Array.from({ length: P + 1 }, () => new Int32Array(m))
  const statLines = Array.from({ length: P + 1 }, () => new Int32Array(m))
  const upsFrom = new Int32Array(P + 1)
  for (let i = P - 1; i >= 0; i--) {
    upsFrom[i] = upsFrom[i + 1] + ups[i]
    for (let j = 0; j < m; j++) {
      const here = (elig[i] >> j) & 1
      statCap[i][j] = statCap[i + 1][j] + here * (1 + ups[i])
      statLines[i][j] = statLines[i + 1][j] + here
    }
  }
  // (necessary only: a quick cut before the search)
  const bounded = (i: number, left: Int32Array) => {
    let total = 0
    let lines = 0
    let stats = 0
    for (let j = 0; j < m; j++) {
      const n = left[j]
      if (!n) continue
      if (n > statCap[i][j]) return false
      total += n
      lines += Math.min(n, statLines[i][j])
      stats++
    }
    const slots = LINES * (P - i)
    return stats <= slots && total - Math.min(lines, slots) <= upsFrom[i]
  }
  const layout: KqmRolls[] = pieces.map(() => ({}))
  const failed = new Set<string>()
  const place = (i: number, left: Int32Array): boolean => {
    if (i === P) return left.every((n) => n === 0)
    if (!bounded(i, left)) return false
    const key = `${i}|${left.join(',')}`
    if (failed.has(key)) return false
    const avail: number[] = []
    for (let j = 0; j < m; j++)
      if (left[j] > 0 && (elig[i] >> j) & 1) avail.push(j)
    avail.sort(
      (a, b) => left[b] - statCap[i + 1][b] - (left[a] - statCap[i + 1][a])
    )
    const rolls = new Int32Array(m)
    const next = new Int32Array(m)
    const tryLines = (lines: readonly number[]) => {
      const room = lines.map((j) => Math.min(left[j], 1 + ups[i]) - 1)
      const total = Math.min(
        ups[i],
        room.reduce((a, b) => a + b, 0)
      )
      // (each piece filled as fully as it can be: fewer rolls on it never help the pieces after)
      const spread = (at: number, rest: number): boolean => {
        if (at === lines.length) {
          if (rest) return false
          next.set(left)
          for (const j of lines) next[j] -= rolls[j]
          if (!place(i + 1, next.slice())) return false
          const piece: KqmRolls = {}
          for (const j of lines) piece[stats[j]] = rolls[j]
          layout[i] = piece
          return true
        }
        let after = 0
        for (let a = at + 1; a < lines.length; a++) after += room[a]
        const j = lines[at]
        for (
          let u = Math.min(room[at], rest);
          u >= Math.max(0, rest - after);
          u--
        ) {
          rolls[j] = 1 + u
          if (spread(at + 1, rest - u)) return true
        }
        rolls[j] = 0
        return false
      }
      return spread(0, total)
    }
    let found = false
    if (avail.length <= LINES) found = tryLines(avail)
    else {
      const pick: number[] = []
      const choose = (from: number): boolean => {
        if (pick.length === LINES) return tryLines(pick)
        for (let a = from; a <= avail.length - (LINES - pick.length); a++) {
          pick.push(avail[a])
          if (choose(a + 1)) return true
          pick.pop()
        }
        return false
      }
      found = choose(0)
    }
    if (!found) failed.add(key)
    return found
  }
  return place(0, Int32Array.from(need)) ? layout : undefined
}

/** A packed layout as a build's pieces: each piece's lines and the upgrades on them */
export const ownLayout = (packed: readonly KqmRolls[]): KqmPiece[] =>
  packed.map((piece) => {
    const lines = allSubstatKeys.filter((k) => (piece[k] ?? 0) > 0)
    const ups: KqmRolls = {}
    for (const k of lines) if (piece[k]! > 1) ups[k] = piece[k]! - 1
    return { lines, ups, random: {} }
  })

/** Custom's rolls in all */
export const ownRollsTotal = (own: Pick<KqmOwnRolls, 'subs'>) =>
  allSubstatKeys.reduce((sum, k) => sum + (own.subs[k] ?? 0), 0)

/**
 * The most rolls a substat can have on five 5★ pieces: a line and every upgrade on each piece
 * that can have it (flat HP is the flower's main stat, flat ATK the plume's)
 */
export const ownStatMax = (key: SubstatKey) =>
  key === 'hp' || key === 'atk' ? kqmLimitMax - 6 : kqmLimitMax

/** What is wrong with Custom's rolls: a substat over its most, too many in all, or no fit */
export type OwnRollsProblem =
  | { kind: 'stat'; key: SubstatKey; max: number }
  | { kind: 'total'; total: number; max: number }
  | { kind: 'fit' }

/**
 * Whether Custom's rolls fit on five 5★ pieces with some main stats: the goblet and circlet at
 * a main stat no substat shares (an Elemental DMG Bonus, Healing Bonus), the sands at whichever
 * of its main stats leaves room. With other main stats a run may find no room: it skips them.
 */
export function ownRollsProblem(
  own: Pick<KqmOwnRolls, 'subs'>
): OwnRollsProblem | undefined {
  for (const key of allSubstatKeys) {
    const max = ownStatMax(key)
    if ((own.subs[key] ?? 0) > max) return { kind: 'stat', key, max }
  }
  const total = ownRollsTotal(own)
  if (total > kqmOwnRollsMax)
    return { kind: 'total', total, max: kqmOwnRollsMax }
  const piece = (main: MainStatKey): OwnPiece => ({
    eligible: allSubstatKeys.filter((k) => k !== main),
    ups: 5,
  })
  const fits = artifactSandsStatKeys.some(
    (sands) =>
      !!packOwnRolls(
        [
          piece('hp'),
          piece('atk'),
          piece(sands),
          piece('pyro_dmg_'),
          piece('heal_'),
        ],
        own.subs
      )
  )
  return fits ? undefined : { kind: 'fit' }
}
