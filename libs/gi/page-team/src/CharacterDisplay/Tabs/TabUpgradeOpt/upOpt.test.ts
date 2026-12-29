import type { ArtifactSlotKey } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import {
  accumulateEvaluations,
  evalMarkovNode,
  expandNodes,
} from '@genshin-optimizer/gi/upopt'
import { dynRead, prod, sum } from '@genshin-optimizer/gi/wr'
import { describe, expect, it, vi } from 'vitest'
import { UpOptCalculatorV2 } from './upOpt'

const none = { setKeys: [], mainStats: [] }
const noBuild = {
  flower: undefined,
  plume: undefined,
  sands: undefined,
  goblet: undefined,
  circlet: undefined,
}
const artifact = (
  id: string,
  slotKey: ArtifactSlotKey,
  level: number,
  substats: [string, number][]
) =>
  ({
    id,
    setKey: 'GladiatorsFinale',
    slotKey,
    level,
    rarity: 5,
    mainStatKey: 'hp_',
    location: '',
    lock: false,
    totalRolls: level ? 9 : undefined,
    substats: substats.map(([key, value]) => ({
      key,
      value,
      accurateValue: value,
      initialValue: value,
    })),
  }) as unknown as ICachedArtifact
const fresh = artifact('fresh', 'sands', 0, [
  ['atk_', 5.83],
  ['critRate_', 3.89],
  ['def', 19.45],
])
const worn = artifact('worn', 'sands', 20, [
  ['atk_', 11.07],
  ['critRate_', 6.61],
  ['critDMG_', 14.76],
  ['enerRech_', 5.18],
])

const atk = sum(800, prod(1500, sum(1, dynRead('atk_'))))
const crit = sum(1, prod(dynRead('critRate_'), dynRead('critDMG_')))
const calculator = (define = false) =>
  new UpOptCalculatorV2(
    [prod(atk, crit), sum(1, dynRead('enerRech_'))],
    [0, 1.05],
    { ...noBuild, sands: worn },
    define ? [] : [fresh, worn],
    { enabled: true, minTotal: 2 },
    {
      enabled: define,
      setSlotMainStatKeys: {
        flower: none,
        plume: none,
        sands: { setKeys: ['GladiatorsFinale'], mainStats: ['hp_'] },
        goblet: none,
        circlet: none,
      },
      substats: ['critRate_', 'critDMG_'],
    }
  )

describe('the exact calculation of an upgrade', () => {
  const chart = { left: 2300, right: 4500, bins: 50 }

  it('comes to what the whole tree of its outcomes comes to', async () => {
    const calc = calculator()
    const kinds = new Set<string>()
    for (let ix = 0; ix < calc.candidates.length; ix++) {
      calc.calcSlowToIndex(ix + 1)
      const { tree, info } = calc.candidates[ix]
      kinds.add(info.type)
      const outcomes = expandNodes(tree).map(({ p, n }) => ({
        p,
        n: evalMarkovNode(calc.obj, n),
      }))
      expect(await calc.calcExactAsync(ix, chart)).toBe(true)
      const { result, evalMode } = calc.candidates[ix]
      expect(evalMode).toBe('values')
      expect(result).toEqual(accumulateEvaluations(outcomes))

      const step = (chart.right - chart.left) / chart.bins
      const bars = calc.histogram(ix, chart).slice(1, -1)
      for (let bar = 0; bar < chart.bins; bar++) {
        const from = chart.left + bar * step
        let [est, estCons] = [0, 0]
        for (const { p, n } of outcomes) {
          const { f_mu, constr_prob } = n.evaluation
          if (f_mu[0] < from || f_mu[0] > from + step) continue
          est += p
          estCons += p * constr_prob
        }
        expect(bars[2 * bar].est).toBeCloseTo(est, 10)
        expect(bars[2 * bar].estCons).toBeCloseTo(estCons, 10)
      }
    }
    expect(kinds).toEqual(new Set(['levelUp', 'reshape']))
  })

  it('keeps little of a defined artifact, of all it can turn out as', async () => {
    vi.spyOn(console, 'warn').mockReturnValue()
    const calc = calculator(true)
    expect(calc.candidates).toHaveLength(1)
    expect(await calc.calcExactAsync(0, chart)).toBe(true)
    const { tree, outcomes } = calc.candidates[0]
    expect(tree).toEqual([])
    expect(outcomes!.value.length).toBeLessThanOrEqual(20_000)
  })
})
