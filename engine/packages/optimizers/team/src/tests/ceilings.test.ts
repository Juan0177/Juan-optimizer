/** Ceilings taken at random places, against every build of small random inventories. */
import type { OptNode } from '@genshin-optimizer/gi/wr'
import {
  frac,
  max,
  min,
  precompute,
  prod,
  res,
  sum,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { createCeilings } from '../ceilings'
import { proofRows } from '../proofRows'
import type { Art } from './searchProblems'
import {
  atk,
  blizzard,
  damage,
  emblem,
  energy,
  gladiators,
  inventory,
  noblesse,
  problemOf,
  r,
  random,
} from './searchProblems'

/**
 * Every build's formulas and their ceilings, over the builds with 4 pieces of a set, then the
 * others. `inBuild`: taken at a build, else at a random place between pieces.
 */
function* builds(formulas: readonly OptNode[], seed: number, inBuild = false) {
  const rand = random(seed)
  const pick = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)]
  // (a slot with one piece is a case of its own)
  const single = pick(['flower', 'sands', 'circlet', ''])
  const arts = inventory(seed, 4).filter(
    (art) => art.slotKey !== single || art.id.endsWith('0')
  )
  const [objective, ...others] = formulas
  const { graph, ceilingRows, bySlot, pieces, plans, bonusRows, planOf } =
    proofRows({
      ...problemOf(
        arts,
        others.map((value) => ({ value, min: 1 }))
      ),
      objective,
    })!
  const { stats } = ceilingRows
  const ceilingsOf = createCeilings(graph, ceilingRows)
  const compute = precompute([...formulas], {}, (read) => read.path[1], 5)
  const all = bySlot.reduce<number[][]>(
    (some, own) => some.flatMap((build) => own.map((i) => [...build, i])),
    [[]]
  )
  for (const four of [true, false]) {
    const own = plans.filter(({ n }) => (n === 4) === four)
    const inPlans = all.filter((build) => (planOf(build).n === 4) === four)
    if (!own.length || !inPlans.length) continue
    const slots = [
      ...bySlot,
      ...[0, 1].map((side) => [
        ...new Set(
          own.flatMap((plan) => bonusRows(plan).map((rows) => rows[side]))
        ),
      ]),
    ]
    const at = pick(inPlans)
    const home = [...at, ...pick(bonusRows(planOf(at)))]
    const ceilings = ceilingsOf(
      slots.map((rows, s) => {
        const other = stats[pick(rows)]
        const share = inBuild ? 0 : rand()
        return {
          rows,
          center: stats[home[s]].map(
            (x, k) => x * (1 - share) + other[k] * share
          ),
        }
      })
    )
    for (const build of inPlans) {
      const values = compute(
        build.map((i) => ({ values: (pieces[i] as Art).stats })) as never
      )
      for (const bonus of bonusRows(planOf(build)))
        for (const [o, { base, gains, linear }] of ceilings.entries())
          yield {
            value: linear ? values[o] : Math.log(Math.max(0, values[o])),
            ceiling: [...build, ...bonus].reduce((x, i) => x + gains[i], base),
            linear,
            output: o,
            atHome: build === at && bonus.every((i) => home.includes(i)),
          }
    }
  }
}

const rate = min(1, sum(0.05, r('cr'), threshold(r(blizzard), 4, 0.6, 0)))
/** Hits that are a CRIT or not, near 100% */
const critOrNot = (share: number) =>
  sum(
    prod(share, rate, atk, sum(1.5, r('cd'))),
    prod(sum(share, prod(-share, rate)), sum(atk, prod(2, r('em'))))
  )
const formulas: Record<string, OptNode> = {
  'team-like damage': damage,
  'a hit that is a CRIT or not, near 100%': critOrNot(1),
  'a share of a hit that is a CRIT or not': critOrNot(0.02),
  'the larger of two hits': max(prod(2, atk), prod(9, r('em')), 700),
  'a stat with a cap': prod(min(atk, 1200), sum(1, r('cd'))),
  'a set bonus taken away': prod(
    atk,
    sum(1, prod(-0.7, threshold(r(noblesse), 2, 1, 0)))
  ),
  'a set bonus that is a hit': sum(
    threshold(r(emblem), 4, prod(3, atk), 0),
    threshold(r(gladiators), 2, atk, prod(4, r('em')))
  ),
  'a hit from so much of a stat': threshold(r('em'), 120, prod(5, atk), 900),
  'RES that falls with a stat': prod(atk, res(sum(0.3, prod(-1, r('cr'))))),
  'a factor that can be below 0': prod(atk, sum(r('cd'), -0.3)),
  'two factors that can be below 0': prod(
    sum(r('cr'), -0.2),
    sum(r('cd'), -0.3)
  ),
  'a hit some pieces leave at 0': prod(r('em'), r('cr'), frac(r('atk'), 90)),
  'nothing above 0': prod(-1, atk),
}
/** A character whose CRIT Rate starts far below 0: most builds have none, the best barely */
const rareCrit = prod(
  atk,
  sum(1, prod(max(sum(-0.6, r('cr')), 0), sum(0.5, r('cd')), 8))
)

describe('ceilings', () => {
  it.each(
    Object.entries(formulas)
  )('leave no build above them: %s', (_, formula) => {
    let checked = 0
    let most = Number.NEGATIVE_INFINITY
    for (let seed = 1; seed <= 12; seed++)
      for (const { value, ceiling } of builds([formula], seed)) {
        // (0 has no logarithm to compare)
        most = Math.max(most, value === ceiling ? 0 : value - ceiling)
        checked++
      }
    expect(checked).toBeGreaterThan(5000)
    expect(most).toBeLessThan(1e-10)
  })

  it('stay finite for a stat that most builds have below 0', () => {
    let reached = 0
    let most = Number.NEGATIVE_INFINITY
    for (let seed = 1; seed <= 40; seed++)
      for (const { value, ceiling } of builds([rareCrit], seed)) {
        most = Math.max(most, value - ceiling)
        if (!Number.isFinite(ceiling)) reached++
      }
    expect(most).toBeLessThan(1e-10)
    expect(reached).toBe(0)
  })

  it('are the damage itself where they are taken', () => {
    let homes = 0
    for (let seed = 1; seed <= 12; seed++)
      for (const { value, ceiling, atHome } of builds([damage], seed, true)) {
        if (!atHome) continue
        expect(ceiling).toBeCloseTo(value, 9)
        homes++
      }
    expect(homes).toBeGreaterThan(12)
  })

  it('are as near for a share of a hit that is a CRIT or not as for the hit', () => {
    let checked = 0
    for (let seed = 1; seed <= 12; seed++) {
      const shares = [...builds([critOrNot(0.02)], seed)]
      for (const [i, { ceiling }] of [
        ...builds([critOrNot(1)], seed),
      ].entries()) {
        expect(shares[i].ceiling - Math.log(0.02)).toBeCloseTo(ceiling, 9)
        checked++
      }
    }
    expect(checked).toBeGreaterThan(5000)
  })

  it('are a requirement itself when it is a sum of stats', () => {
    const crit = sum(0.05, r('cr'), threshold(r(blizzard), 2, 0.1, 0))
    for (let seed = 1; seed <= 6; seed++)
      for (const { value, ceiling, output, linear } of builds(
        [damage, energy, crit],
        seed
      )) {
        expect(linear).toBe(output > 0)
        if (linear) expect(ceiling).toBeCloseTo(value, 9)
      }
  })
})
