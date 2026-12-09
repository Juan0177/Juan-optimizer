import type { MainStatKey, SubstatKey } from '@genshin-optimizer/gi/consts'
import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { OwnPiece } from './ownRolls.js'
import { ownLayout, ownRollsProblem, packOwnRolls } from './ownRolls.js'
import type { KqmRolls } from './pieces.js'

const piece = (main: MainStatKey, ups = 5): OwnPiece => ({
  eligible: allSubstatKeys.filter((k) => k !== main),
  ups,
})
const set = (
  sands: MainStatKey,
  goblet: MainStatKey,
  circlet: MainStatKey,
  fourStar = 0
) =>
  (['hp', 'atk', sands, goblet, circlet] as MainStatKey[]).map((main, i) =>
    piece(main, i < fourStar ? 3 : 5)
  )

/** Every piece one the game can make, and each stat's rolls as asked */
function expectValid(
  pieces: readonly OwnPiece[],
  counts: KqmRolls,
  layout: KqmRolls[]
) {
  const sums: KqmRolls = {}
  layout.forEach((rolls, i) => {
    const lines = Object.entries(rolls).filter(([, n]) => n! > 0)
    expect(lines.length).toBeLessThanOrEqual(4)
    let ups = 0
    for (const [k, n] of lines) {
      expect(pieces[i].eligible).toContain(k)
      ups += n! - 1
      sums[k as SubstatKey] = (sums[k as SubstatKey] ?? 0) + n!
    }
    expect(ups).toBeLessThanOrEqual(pieces[i].ups)
  })
  for (const k of allSubstatKeys) expect(sums[k] ?? 0).toBe(counts[k] ?? 0)
}

/** Brute force: every piece's every roll vector (not only the fullest ones) */
function bruteFits(pieces: readonly OwnPiece[], counts: KqmRolls) {
  const stats = allSubstatKeys.filter((k) => (counts[k] ?? 0) > 0)
  const memo = new Map<string, boolean>()
  const go = (i: number, left: number[]): boolean => {
    if (i === pieces.length) return left.every((n) => !n)
    // (plain capacity: no piece holds more than 4 lines and its upgrades, one stat a line and all)
    const rest = pieces.slice(i)
    if (
      left.reduce((a, b) => a + b, 0) >
        rest.reduce((a, p) => a + 4 + p.ups, 0) ||
      stats.some(
        (k, j) =>
          left[j] >
          rest.reduce((a, p) => a + (p.eligible.includes(k) ? 1 + p.ups : 0), 0)
      )
    )
      return false
    const key = `${i}|${left}`
    const known = memo.get(key)
    if (known !== undefined) return known
    let ok = false
    const r = left.map(() => 0)
    const rec = (j: number, lines: number, ups: number): boolean => {
      if (j === stats.length)
        return go(
          i + 1,
          left.map((n, a) => n - r[a])
        )
      for (let n = 0; n <= left[j]; n++) {
        if (n > 0 && !pieces[i].eligible.includes(stats[j])) break
        const l = lines + (n > 0 ? 1 : 0)
        const u = ups + Math.max(0, n - 1)
        if (l > 4 || u > pieces[i].ups) break
        r[j] = n
        if (rec(j + 1, l, u)) return true
      }
      r[j] = 0
      return false
    }
    ok = rec(0, 0, 0)
    memo.set(key, ok)
    return ok
  }
  return go(
    0,
    stats.map((k) => counts[k]!)
  )
}

/** A seeded random number generator (mulberry32) */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const MAINS: MainStatKey[] = [
  'hp_',
  'atk_',
  'def_',
  'eleMas',
  'enerRech_',
  'critRate_',
  'critDMG_',
  'pyro_dmg_',
]

describe('Custom rolls on five pieces', () => {
  it('holds a substat on every piece, a line and every upgrade', () => {
    const pieces = set('atk_', 'pyro_dmg_', 'critDMG_')
    const counts = { critRate_: 30 }
    const layout = packOwnRolls(pieces, counts)!
    expectValid(pieces, counts, layout)
  })

  it('finds no room for more upgrades than the pieces have', () => {
    // (CRIT Rate 30 takes every upgrade: CRIT DMG gets lines only)
    expect(
      packOwnRolls(set('atk_', 'pyro_dmg_', 'heal_'), {
        critRate_: 30,
        critDMG_: 15,
      })
    ).toBeUndefined()
    expect(
      packOwnRolls(set('atk_', 'pyro_dmg_', 'heal_'), {
        critRate_: 30,
        critDMG_: 5,
      })
    ).toBeDefined()
  })

  it('keeps a substat off the piece with it as main stat', () => {
    expect(
      packOwnRolls(set('atk_', 'pyro_dmg_', 'critRate_'), { critRate_: 25 })
    ).toBeUndefined()
    expect(
      packOwnRolls(set('atk_', 'pyro_dmg_', 'critRate_'), { critRate_: 24 })
    ).toBeDefined()
    expect(
      packOwnRolls(set('eleMas', 'eleMas', 'eleMas'), { eleMas: 13 })
    ).toBeUndefined()
    expect(
      packOwnRolls(set('eleMas', 'eleMas', 'eleMas'), { eleMas: 12 })
    ).toBeDefined()
  })

  it('gives a 4★ piece 2 fewer upgrades', () => {
    const pieces = set('atk_', 'pyro_dmg_', 'heal_', 2)
    expect(packOwnRolls(pieces, { critRate_: 27 })).toBeUndefined()
    const layout = packOwnRolls(pieces, { critRate_: 26 })!
    expectValid(pieces, { critRate_: 26 }, layout)
    expect(layout[0].critRate_).toBeLessThanOrEqual(4)
  })

  it('fits all ten substats on a full set, at most 4 a piece', () => {
    const pieces = set('atk_', 'pyro_dmg_', 'critRate_')
    const counts: KqmRolls = {
      hp: 2,
      hp_: 2,
      atk: 2,
      atk_: 4,
      def: 2,
      def_: 2,
      eleMas: 3,
      enerRech_: 4,
      critRate_: 10,
      critDMG_: 14,
    }
    const layout = packOwnRolls(pieces, counts)!
    expectValid(pieces, counts, layout)
    expect(ownLayout(layout).every((p) => p.lines.length <= 4)).toBe(true)
  })

  it('agrees with a brute force on random sets and rolls', () => {
    const next = random(7)
    let fits = 0
    for (let trial = 0; trial < 400; trial++) {
      const pick = () => MAINS[Math.floor(next() * MAINS.length)]
      const pieces = set(pick(), pick(), pick(), next() < 0.2 ? 2 : 0)
      const stats = [...allSubstatKeys]
        .sort(() => next() - 0.5)
        .slice(0, 2 + Math.floor(next() * 6))
      // (every other trial near a full set, a few stats taking most of it)
      const hard = trial % 2 === 1
      const counts: KqmRolls = {}
      let left = hard
        ? 38 + Math.floor(next() * 8)
        : 30 + Math.floor(next() * 16)
      for (const k of stats) {
        const n = Math.min(left, Math.floor(next() * (hard ? 26 : 16)))
        if (n) counts[k] = n
        left -= n
      }
      const layout = packOwnRolls(pieces, counts)
      const brute = bruteFits(pieces, counts)
      fits += brute ? 1 : 0
      expect(!!layout, JSON.stringify({ pieces, counts })).toBe(brute)
      if (layout) expectValid(pieces, counts, layout)
    }
    // (both kinds: about 290 fit, 110 do not)
    expect(fits).toBeGreaterThan(200)
    expect(fits).toBeLessThan(350)
  }, 60_000)

  it('settles even ten substats near a full set quickly', () => {
    const next = random(11)
    let slowest = 0
    for (let trial = 0; trial < 300; trial++) {
      const pick = () => MAINS[Math.floor(next() * MAINS.length)]
      const pieces = set(pick(), pick(), pick())
      const counts: KqmRolls = {}
      let left = 40 + Math.floor(next() * 6)
      for (const k of [...allSubstatKeys].sort(() => next() - 0.5)) {
        const n = Math.min(left, 1 + Math.floor(next() * 8))
        counts[k] = n
        left -= n
        if (!left) break
      }
      const start = performance.now()
      const layout = packOwnRolls(pieces, counts)
      slowest = Math.max(slowest, performance.now() - start)
      if (layout) expectValid(pieces, counts, layout)
    }
    expect(slowest).toBeLessThan(100)
  })

  it('says what is wrong with rolls that cannot be', () => {
    expect(ownRollsProblem({ subs: { critRate_: 10, critDMG_: 20 } })).toBe(
      undefined
    )
    expect(ownRollsProblem({ subs: { hp: 25 } })).toEqual({
      kind: 'stat',
      key: 'hp',
      max: 24,
    })
    expect(
      ownRollsProblem({ subs: { critRate_: 20, critDMG_: 20, atk_: 6 } })
    ).toEqual({ kind: 'total', total: 46, max: 45 })
    expect(ownRollsProblem({ subs: { critRate_: 30, critDMG_: 15 } })).toEqual({
      kind: 'fit',
    })
    // (every sands main stat but one is a substat set here: that one leaves room)
    expect(
      ownRollsProblem({
        subs: { hp_: 6, atk_: 6, def_: 6, eleMas: 6, enerRech_: 6 },
      })
    ).toBeUndefined()
  })
})
