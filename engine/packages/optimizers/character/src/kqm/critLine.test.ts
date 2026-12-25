import type { OptNode } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import type { CritOptim } from './critLine.js'
import { bestSplit, critTriesOf, splitsCanBeat } from './critLine.js'
import { canBeat } from './exactCrit.js'
import { kqmFormulaIR } from './formulaIR.js'
import type { KqmProblem, KqmScore } from './problem.js'
import { betterScore, kqmProblem, scoreAt } from './problem.js'

/** Numbers that are the same in every run */
function numbers(seed: number) {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
}

const num = (value: number): OptNode => ({
  operation: 'const',
  type: 'number',
  value,
  operands: [],
})
const read = (key: string): OptNode => ({
  operation: 'read',
  type: 'number',
  path: ['dyn', key],
  accu: 'add',
  operands: [],
})
const op = (
  operation: 'add' | 'mul' | 'min' | 'max',
  ...operands: OptNode[]
): OptNode => ({ operation, operands })

/** Terms that more CRIT never lowers: hits, and ones ranked by a kink in what CRIT DMG gives */
function problemOf(random: () => number, terms: number, short: boolean) {
  const rate = op(
    'min',
    op('max', op('add', read('critRate_'), num(0.05)), num(0)),
    num(1)
  )
  const damage = op('add', read('critDMG_'), num(0.5))
  const formulas = Array.from({ length: terms }, () => {
    const size = op(
      'mul',
      num(300 + 9000 * random()),
      op('add', num(1), read('atk_'))
    )
    const kind = random()
    const gain =
      kind < 0.5
        ? damage
        : op('max', damage, op('mul', num(0.4 + random()), damage, damage))
    const crit = op('add', num(1), op('mul', rate, gain))
    return kind < 0.8
      ? op('mul', size, crit)
      : op('min', op('mul', size, crit), num(9000 + 9000 * random()))
  })
  const graph = kqmFormulaIR([
    ...formulas,
    ...(short ? [op('add', read('critRate_'), num(0.05))] : []),
  ])
  return kqmProblem({
    nTerms: terms,
    mins: short ? [0.3 + 0.5 * random()] : [],
    scales: graph.columns,
    graph,
  })
}

function lineOf(problem: KqmProblem, random: () => number) {
  const baseStats = problem.statsOf({
    atk_: random(),
    critRate_: 0.3 * random(),
    critDMG_: 0.6 * random(),
  })
  const crit: CritOptim = {
    crCol: problem.columnOf('critRate_'),
    cdCol: problem.columnOf('critDMG_'),
    crStep: 0.0066,
    cdStep: 0.0132,
    maxCr: 150,
    maxCd: 150,
    concave: false,
  }
  return { baseStats, crit }
}

describe('CRIT splits scored many at once', () => {
  const run = (
    check: (at: {
      problem: KqmProblem
      crit: CritOptim
      line: Parameters<typeof splitsCanBeat>[2]
      scores: (KqmScore & { rCr: number })[]
      best: KqmScore
      random: () => number
    }) => void
  ) => {
    for (let seed = 1; seed <= 24; seed++) {
      const random = numbers(seed * 7919)
      const problem = problemOf(random, 1 + (seed % 4), seed % 3 === 0)
      const { baseStats, crit } = lineOf(problem, random)
      const stats = new Float64Array(baseStats)
      // (what one box finds is where the next one starts)
      for (let i = 0; i < 25; i++) {
        const total = Math.floor(random() * 220)
        const loCr = Math.max(Math.floor(random() * 20), total - crit.maxCd)
        const hiCr = Math.min(total, crit.maxCr)
        if (loCr > hiCr) continue
        const scores = []
        for (let rCr = loCr; rCr <= hiCr; rCr++) {
          stats[crit.crCol] = baseStats[crit.crCol] + rCr * crit.crStep
          stats[crit.cdCol] =
            baseStats[crit.cdCol] + (total - rCr) * crit.cdStep
          scores.push({ rCr, ...scoreAt(problem, stats) })
        }
        const best = scores.reduce((a, b) => (betterScore(b, a) ? b : a))
        const line = { baseStats, stats, total, loCr, hiCr }
        check({ problem, crit, line, scores, best, random })
      }
    }
  }

  it('says whether one can beat a build, like trying each', () => {
    let yes = 0
    let no = 0
    run(({ problem, crit, line, scores, best, random }) => {
      const tries = problem.critTries!
      const near = [0, 1e-12, -1e-12, 1e-6, -1e-6, 0.01, -0.01, random() - 0.5]
      for (const part of near) {
        const than = { ...best, total: best.total * (1 + part) }
        const can = scores.some((score) => canBeat(score, than))
        expect(splitsCanBeat(tries, crit, line, than)).toBe(can)
        if (can) yes++
        else no++
      }
      for (const deficit of [best.deficit + 0.01, best.deficit - 0.01]) {
        const than = { total: best.total * random() * 2, deficit }
        expect(splitsCanBeat(tries, crit, line, than)).toBe(
          scores.some((score) => canBeat(score, than))
        )
      }
    })
    expect(yes).toBeGreaterThan(1000)
    expect(no).toBeGreaterThan(1000)
  })

  it('finds the best of those allowed, like trying each', () => {
    run(({ problem, crit, line, scores, best, random }) => {
      const tries = problem.critTries!
      const { total, deficit } = bestSplit(tries, crit, line)!.score
      expect(Math.abs(total / best.total - 1)).toBeLessThan(1e-12)
      expect(Math.abs(deficit - best.deficit)).toBeLessThan(1e-12)
      const step = 2 + Math.floor(random() * 5)
      const isAllowed = (rCr: number) => rCr % step === 1
      const allowed = scores.filter(({ rCr }) => isAllowed(rCr))
      const top = allowed.length
        ? allowed.reduce((a, b) => (betterScore(b, a) ? b : a))
        : undefined
      const found = bestSplit(tries, crit, line, isAllowed)
      expect(found?.rCr).toBe(top?.rCr)
      const than = { ...best, total: best.total * (1 - 1e-4) }
      const beating = bestSplit(tries, crit, line, isAllowed, than)
      expect(beating?.rCr).toBe(
        top && betterScore(top, than) ? top.rCr : undefined
      )
      expect(bestSplit(tries, crit, line, undefined, best)).toBeUndefined()
    })
  })

  it('has code of its own only once a problem is asked about many', () => {
    const random = numbers(5)
    const problem = problemOf(random, 2, false)
    const { crit } = lineOf(problem, random)
    const first = Array.from({ length: 399 }, () => critTriesOf(problem, crit))
    expect(first.every((tries) => tries === undefined)).toBe(true)
    const tries = critTriesOf(problem, crit)
    expect(tries).toBe(problem.critTries)
    // (another search of the same problem has it at once)
    expect(critTriesOf(problem, lineOf(problem, random).crit)).toBe(tries)
    const { graph } = problem
    const plain = kqmProblem(
      { nTerms: 2, mins: [], scales: graph!.columns, graph },
      false,
      'javascript'
    )
    expect(plain.critTries).toBeUndefined()
  })
})
