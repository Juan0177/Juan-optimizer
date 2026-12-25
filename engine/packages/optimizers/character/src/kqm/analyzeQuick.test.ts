/** The quick proof of a formula: what it claims, tried with random stats */
import type { SubstatKey } from '@genshin-optimizer/gi/consts'
import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import {
  constant,
  customRead,
  frac,
  max,
  min,
  prod,
  res,
  sum,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { pick, rng } from '../tests/customRollsOracle.js'
import { analyzeQuickly } from './analyzeQuick.js'
import { graphValues, kqmFormulaIR } from './formulaIR.js'
import { KQM_SUBSTAT_ROLLS } from './standards.js'

const ROLL_VALUES = allSubstatKeys.map((k) => KQM_SUBSTAT_ROLLS[k])
const read = (key: string) => customRead(['dyn', key])
const less = (formula: OptNode) => prod(-1, formula)
const critRate = (base: number) =>
  max(0, min(1, sum(base, read('critRate_')))) as OptNode
const critDamage = (base: number) => sum(1, base, read('critDMG_')) as OptNode

function claimsOf(terms: OptNode[], needs: OptNode[] = []) {
  const graph = kqmFormulaIR([...terms, ...needs])
  const values = graphValues(graph)
  return {
    claims: analyzeQuickly(graph, terms.length, ROLL_VALUES),
    columns: graph.columns,
    outputs: (stats: ReadonlyMap<string, number>) => [
      ...values(Float64Array.from(graph.columns, (k) => stats.get(k) ?? 0)),
    ],
  }
}

type R = () => number
const ATK = (r: R) =>
  sum(800 * r(), prod(800, read('atk_')), prod(pick(r, [1, 1, 2]), read('atk')))
const MASTERY = (r: R) =>
  sum(prod(6, frac(sum(300 * r(), read('eleMas')), 2000)), 1)
const FROM_HP = (r: R, by = 0.03 * r()) => min(900 * r(), prod(by, read('hp')))

/** A stat total of an earlier moment in place of the one now: that one less itself */
const swapped = (now: OptNode, then: OptNode) => sum(now, then, less(now))

/** What a hit goes by: stats and buffs, some of them from an earlier moment */
function amount(r: R): OptNode {
  const fromHp = FROM_HP(r)
  const rising = [
    ATK(r),
    MASTERY(r),
    sum(1, read('pyro_dmg_'), prod(0.001 * r(), fromHp)),
    res(sum(0.3 * r(), prod(-0.001, fromHp))),
    frac(sum(1000, fromHp), 500),
    sum(1, threshold(read('EmblemOfSeveredFate'), 4, 0.5 * r(), 0)),
    threshold(ATK(r), 900, 1.2, 1),
    swapped(ATK(r), ATK(r)),
    swapped(FROM_HP(r), sum(900, fromHp)),
    sum(700, prod(0.7, shared(r, 0.9 * r()))),
    threshold(5, 4, ATK(r), prod(-1, ATK(r))),
    min(ATK(r), sum(9e9, prod(2, ATK(r)))),
  ]
  const others = [
    res(sum(0.3 * r(), prod(0.001, fromHp))),
    frac(sum(1000, prod(-2, fromHp)), 500),
    frac(sum(-700, prod(0.1, read('hp'))), 500),
    threshold(ATK(r), 900, 0.8, 1),
    sum(500, less(prod(0.5, ATK(r)))),
    sum(1, prod(0.001, sum(prod(0.03, read('hp')), less(FROM_HP(r, 0.03))))),
    sum(700, prod(0.7, shared(r, 1 + 2 * r()))),
  ]
  const part = () => pick(r, r() < 0.93 ? rising : others)
  return prod(part(), part(), r()) as OptNode
}

/**
 * A stat with a buff by the team's highest one put on, and the same of a moment ago taken off again:
 * less than the stat adds, where the buff is a `share` of it under 1
 */
function shared(r: R, share: number): OptNode {
  const cap = 100 + 300 * r()
  const own = sum(300 * r(), read('eleMas'))
  const at = () => {
    const stat = sum(own, 200 * r())
    const highest = max(900 * r(), 100, stat)
    return pick(r, [
      sum(stat, min(cap, prod(share, highest))),
      sum(stat, prod(share, min(cap, highest))),
    ]) as OptNode
  }
  return sum(own, at(), less(at())) as OptNode
}

/** A hit's amount where it crits, or something close to it that may be less */
function critOf(r: R, base: number, rest: OptNode): OptNode {
  const damage = critDamage(r())
  return pick(r, [
    () => prod(sum(base, rest), damage),
    () => prod(sum(base, rest), damage),
    () => prod(sum(base, rest), critDamage(-0.5 * r())),
    () => prod(rest, damage),
    () => prod(sum(base, prod(pick(r, [1.2, 0.8]), rest)), damage),
    () => sum(base * pick(r, [1.2, 0.8]), prod(rest, damage)),
    () => sum(base, prod(rest, damage)),
  ])() as OptNode
}

/** Hits that rank among each other, one of them more where it crits */
function ranked(r: R): OptNode {
  const others = [amount(r), constant(1e5 * r()), amount(r)] as OptNode[]
  const [base, rest] = [pick(r, [0, 5000 * r()]), amount(r)]
  const own = sum(base, rest) as OptNode
  const rate = critRate(r())
  const all = (first: OptNode) => {
    const hits = [first, ...others]
    const pairs = hits.flatMap((a, i) =>
      hits.slice(i + 1).map((b) => min(a, b))
    )
    return sum(
      prod(0.1, sum(...hits)),
      prod(0.5, max(...hits)),
      prod(0.3, max(...pairs))
    )
  }
  const by = r()
  return sum(
    prod(sum(1, less(rate)), by, all(own)),
    prod(rate, by * pick(r, [1, 1, 1, 0.9]), all(critOf(r, base, rest)))
  ) as OptNode
}

function hit(r: R): OptNode {
  const crit = sum(1, prod(critRate(r()), sum(r(), read('critDMG_'))))
  return pick(r, [
    () => prod(amount(r), crit),
    () => sum(prod(amount(r), crit), prod(amount(r), crit)),
    () => prod(amount(r), critRate(r())),
    () => prod(amount(r), critRate(r()), critRate(r())),
    () => prod(amount(r), crit, critDamage(r())),
    () => prod(amount(r), critRate(r()), sum(r() - 0.5, read('critDMG_'))),
    () => ranked(r),
    () => ranked(r),
    () => ranked(r),
  ])() as OptNode
}

const LIMITS: Partial<Record<string, number>> = {
  hp: 9000,
  atk: 700,
  eleMas: 900,
  critRate_: 1.2,
  critDMG_: 2.5,
  EmblemOfSeveredFate: 4,
}

describe('the quick proof of a formula', () => {
  const SEEDS = 700
  it('claims nothing that random stats contradict', () => {
    const seen = { proven: 0, not: 0, bent: 0, dominated: 0 }
    for (let seed = 0; seed < SEEDS; seed++) {
      const r = rng(9000 + seed)
      const terms = [hit(r), hit(r)].slice(0, 1 + Math.floor(r() * 2))
      const needs = r() < 0.3 ? [pick(r, [ATK(r), read('enerRech_')])] : []
      const { claims, columns, outputs } = claimsOf(terms, needs as OptNode[])
      if (!claims) {
        seen.not++
        continue
      }
      seen.proven++
      const { damageMask, constraintMask, flatDominatedBy } = claims
      const total = (stats: ReadonlyMap<string, number>) =>
        outputs(stats)
          .slice(0, terms.length)
          .reduce((all, value) => all + value, 0)
      for (let point = 0; point < 6; point++) {
        const stats = new Map(
          columns.map((k) => [k, r() < 0.2 ? 0 : r() * (LIMITS[k] ?? 1.5)])
        )
        const more = (key: string, by: number) =>
          new Map(stats).set(key, (stats.get(key) ?? 0) + by)
        const before = outputs(stats)
        allSubstatKeys.forEach((key, i) => {
          if (!columns.includes(key)) return
          const what = `seed ${seed}, ${key}`
          const after = outputs(more(key, r() * (LIMITS[key] ?? 1.5)))
          after.forEach((value, j) => {
            const slack = 1e-9 * (1 + Math.abs(before[j]))
            expect(value, what).toBeGreaterThanOrEqual(before[j] - slack)
            const mask = j < terms.length ? damageMask : constraintMask
            if (!((mask >> i) & 1))
              expect(value, what).toBeLessThanOrEqual(before[j] + slack)
          })
        })
        for (const [flat, percent] of Object.entries(flatDominatedBy)) {
          seen.dominated++
          const roll = (key: string) =>
            total(more(key, KQM_SUBSTAT_ROLLS[key as SubstatKey]))
          expect(roll(percent), `seed ${seed}, ${flat}`).toBeGreaterThanOrEqual(
            roll(flat) * (1 - 1e-12)
          )
        }
        if (!claims.critConcave) continue
        seen.bent++
        const at = (rate: number) =>
          total(more('critRate_', rate).set('critDMG_', 3 - 2 * rate))
        const [a, b, share] = [r() * 0.7, 0.7 + r() * 0.8, r()]
        const middle = at(a + (b - a) * share)
        const line = at(a) * (1 - share) + at(b) * share
        expect(middle, `seed ${seed}`).toBeGreaterThanOrEqual(
          line - 1e-9 * Math.abs(line)
        )
      }
    }
    for (const count of Object.values(seen))
      expect(count, JSON.stringify(seen)).toBeGreaterThan(SEEDS / 20)
  })

  const proven = (formula: OptNode) => !!claimsOf([formula]).claims
  const plain = prod(
    sum(800, prod(800, read('atk_'))),
    sum(1, prod(0.001, read('eleMas')))
  ) as OptNode

  it('compares both halves of a hit that crits or not', () => {
    const rate = critRate(0.05)
    const blend = (crits: OptNode, not: OptNode) =>
      sum(prod(sum(1, less(rate)), 0.3, not), prod(rate, 0.3, crits)) as OptNode
    const more = (of: OptNode, by = 0.5) => prod(of, critDamage(by)) as OptNode
    const withBase = sum(5000, plain) as OptNode
    expect(proven(blend(more(plain), plain))).toBe(true)
    expect(proven(blend(more(withBase), withBase))).toBe(true)
    expect(proven(blend(sum(5000, more(plain)) as OptNode, withBase))).toBe(
      true
    )
    // (less where it crits: always, or while the stats are low)
    expect(proven(blend(plain, more(plain)))).toBe(false)
    expect(proven(blend(more(plain), withBase))).toBe(false)
    expect(proven(blend(more(plain, -0.5), plain))).toBe(false)
  })

  it('knows how much of a stat a share of it can take back', () => {
    const own = sum(20, read('eleMas'))
    const withShare = (share: number, by: number) => {
      const stat = sum(own, by)
      return sum(stat, min(250, prod(share, max(170, stat)))) as OptNode
    }
    const over = (share: number, times: number) =>
      prod(
        plain,
        sum(
          2000,
          own,
          prod(times, sum(withShare(share, 0), less(withShare(share, 90))))
        )
      ) as OptNode
    expect(proven(over(0.25, 1))).toBe(true)
    expect(proven(over(1, 1))).toBe(true)
    expect(proven(over(0.25, 3.9))).toBe(true)
    expect(proven(over(0.25, 4.1))).toBe(false)
    expect(proven(over(1.1, 1))).toBe(false)
  })

  it('goes by the step that one always is, not by the others it might have been', () => {
    const met = threshold(5, 4, plain, prod(-1, plain)) as OptNode
    expect(proven(met)).toBe(true)
    // (two of what is met, less three of it)
    expect(proven(sum(prod(2, met), prod(-3, plain)) as OptNode)).toBe(false)
    const least = min(plain, sum(9e9, plain)) as OptNode
    expect(proven(sum(least, prod(-1.5, plain)) as OptNode)).toBe(false)
  })

  it('tells a capped stat from the stat', () => {
    const buff = sum(300, prod(0.03, read('hp'))) as OptNode
    const over = (cap: number) =>
      prod(plain, sum(1, buff, less(min(cap, buff)))) as OptNode
    expect(proven(over(500))).toBe(false)
    // (always past this cap)
    const { claims } = claimsOf([over(200)])
    const counted = allSubstatKeys.filter(
      (_, i) => claims!.damageMask & (1 << i)
    )
    expect(counted).toEqual(['hp', 'atk_', 'eleMas'])
  })
})
