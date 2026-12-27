/** Formulas on a tape are worth what `precompute` makes of them, copied or put together too */
import { describe, expect, it } from 'vitest'
import type { OptNode } from './optimization'
import { precompute } from './optimization'
import { FormulaTape, TapeFiller, tapeValues } from './tape'
import { collectTerms } from './tapeTerms'
import {
  constant,
  customRead,
  dynRead,
  frac,
  max,
  min,
  prod,
  res,
  sum,
  threshold,
} from './utils'

const READS = ['atk', 'crit', 'eleMas', 'on', 'off']

function randomly(seed: number, reads: readonly string[] = READS) {
  let state = seed
  const random = () =>
    (state = (state * 1103515245 + 12345) % 2 ** 31) / 2 ** 31
  const one = <T>(list: readonly T[]) =>
    list[Math.floor(random() * list.length)]
  /** Formulas that share their parts, as a team's do */
  const formulas = (count: number): OptNode[] => {
    const made: OptNode[] = [
      ...reads.map((key) => customRead(['dyn', key]) as OptNode),
      ...[0, 1, 0.5, -0.3, 2].map((x) => constant(x)),
    ]
    for (let i = 0; i < 12 * reads.length; i++) {
      const some = () => one(made)
      made.push(
        one([
          () => sum(some(), some(), some()),
          () => prod(some(), some()),
          () => prod(some(), some(), some()),
          () => min(some(), some()),
          () => max(some(), some()),
          () => threshold(some(), some(), some(), some()),
          () => res(some()),
          () => frac(max(some(), constant(0)), constant(3)),
        ])() as OptNode
      )
    }
    return made.slice(-count)
  }
  const values = () =>
    Object.fromEntries(
      reads.map((key) => [
        key,
        key.startsWith('o') ? Math.floor(random() * 2) : random() * 2 - 0.2,
      ])
    )
  return { formulas, one, random, values }
}
const expectSame = (got: ArrayLike<number>, wanted: ArrayLike<number>) => {
  expect(got.length).toBe(wanted.length)
  Array.from(got).forEach((x, i) => {
    if (Number.isFinite(wanted[i]))
      expect(Math.abs(x - wanted[i])).toBeLessThanOrEqual(
        1e-9 * Math.max(1, Math.abs(wanted[i]))
      )
  })
}
const worth = (
  tape: FormulaTape,
  steps: readonly number[],
  values: Record<string, number>
) => {
  const all = tapeValues(
    tape,
    tape.columns.map((key) => values[key] ?? Number.NaN)
  )
  return steps.map((step) => all[step])
}
const reference = (formulas: OptNode[]) => {
  const run = precompute(formulas, {}, (read) => read.path[1], 1)
  return (values: Record<string, number>) => run([{ values }])
}

describe('a formula tape', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('has the formulas’ values (%i)', (seed) => {
    const { formulas, values } = randomly(seed)
    const list = formulas(12)
    const tape = new FormulaTape()
    const known = new WeakMap<OptNode, number>()
    const steps = list.map((formula) => tape.addFormula(formula, known))
    const size = tape.size
    // (added once more: nothing new)
    expect(list.map((f) => tape.addFormula(f, new WeakMap()))).toEqual(steps)
    expect(tape.size).toBe(size)
    const run = reference(list)
    const again = reference(tape.formulas(steps))
    for (let i = 0; i < 20; i++) {
      const at = values()
      expectSame(worth(tape, steps, at), run(at))
      expectSame(again(at), run(at))
    }
  })

  it('reads a stat as a sum: one that is missing is 0', () => {
    const tape = new FormulaTape()
    const step = tape.addFormula(dynRead('atk') as OptNode, new WeakMap())
    expect(tape.formulas([step])).toEqual([dynRead('atk')])
  })

  it.each([
    11, 12, 13, 14,
  ])('copies them with some reads known (%i)', (seed) => {
    const { formulas, values } = randomly(seed)
    const list = formulas(12)
    const from = new FormulaTape()
    const to = new FormulaTape()
    const known = new WeakMap<OptNode, number>()
    const steps = list.map((formula) => from.addFormula(formula, known))
    const run = reference(list)
    const filler = new TapeFiller(from, to, (key) => key === 'on')
    const fixed = values()
    filler.fill((key) => (key === 'off' ? fixed['off'] : undefined))
    const column = from.columns.indexOf('on')
    for (const on of [0, 1, 0]) {
      if (column >= 0) filler.enter([to.constant(on)])
      const copied = steps.map((step) => filler.copy(step))
      expect(to.columns).not.toContain('on')
      expect(to.columns).not.toContain('off')
      for (let i = 0; i < 5; i++) {
        const at = { ...values(), off: fixed['off'], on }
        expectSame(worth(to, copied, at), run(at))
      }
    }
  })

  it.each([
    31, 32, 33, 34,
  ])('copies again what a change reaches (%i)', (seed) => {
    const switches = Array.from({ length: 40 }, (_, i) => `on${i}`)
    const { formulas, random } = randomly(seed, ['atk', 'crit', ...switches])
    const from = new FormulaTape()
    const known = new WeakMap<OptNode, number>()
    const steps = formulas(200).map((f) => from.addFormula(f, known))
    const to = new FormulaTape()
    const changing = (key: string) => key.startsWith('on')
    const filler = new TapeFiller(from, to, changing)
    const count = from.columns.filter(changing).length
    expect(count).toBeGreaterThan(32)
    const zero = to.constant(0)
    const values = Array.from({ length: count }, () => zero)
    for (let round = 0; round < 30; round++) {
      // (a few of them change: also into another read, as the parts of an attack do)
      for (let i = 0; i < 1 + round / 5; i++)
        values[Math.floor(random() * count)] =
          random() < 0.8
            ? to.constant(Math.floor(random() * 3))
            : to.read('atk')
      filler.enter(values)
      const some = steps.filter(() => random() < 0.5)
      const anew = new TapeFiller(from, to, changing)
      anew.enter(values)
      expect(some.map((step) => filler.copy(step))).toEqual(
        some.map((step) => anew.copy(step))
      )
    }
  })

  it.each([
    21, 22, 23, 24,
  ])('adds up as many hits as there are (%i)', (seed) => {
    const { formulas, one, random, values } = randomly(seed)
    const list = formulas(10)
    const tape = new FormulaTape()
    const known = new WeakMap<OptNode, number>()
    const steps = list.map((formula) => tape.addFormula(formula, known))
    const terms = Array.from({ length: 40 }, () => ({
      step: one(steps),
      hits: Math.ceil(random() * 9) / 3,
    }))
    const total = collectTerms(tape, terms, (key) => key !== 'eleMas')
    // (the same kind of hit is one term)
    expect(total.length).toBeLessThanOrEqual(steps.length)
    for (let i = 0; i < 20; i++) {
      const at = values()
      const wanted = terms.reduce(
        (all, { step, hits }) => all + hits * worth(tape, [step], at)[0],
        0
      )
      expectSame([worth(tape, total, at).reduce((a, b) => a + b, 0)], [wanted])
    }
  })
})
