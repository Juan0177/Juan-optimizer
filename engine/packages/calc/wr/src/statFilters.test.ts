import { statFilterToNumNode } from './statFilters'
import type { NumNode } from './type'
import { constant } from './utils'

const stat = (value: number, unit?: '%') =>
  ({ ...constant(value), info: { unit } }) as NumNode

/** The minimums of `filters`, for a character with this Energy Recharge, CRIT Rate and EM */
const minimums = (filters: Parameters<typeof statFilterToNumNode>[1]) =>
  statFilterToNumNode(
    {
      display: {
        basic: {
          enerRech_: stat(1, '%'),
          critRate_: stat(0.05, '%'),
          eleMas: stat(0),
        },
      },
    } as unknown as Parameters<typeof statFilterToNumNode>[0],
    filters
  )
const typed = (value: number, disabled = false) => [{ value, disabled }]

describe('a stat’s minimum', () => {
  it.each([
    [1.2, 0.518, 171.8],
    [1.32, 0.518, 183.8],
    [0.05, 0.311, 36.1],
    [1, 0.518, 151.8],
  ])('%d + %d meets %d%%, and a little less does not', (base, main, percent) => {
    const [{ minimum }] = minimums({
      '["basic","enerRech_"]': typed(percent),
    })
    expect(base + main).toBeGreaterThanOrEqual(minimum)
    expect(base + main - 0.0001).toBeLessThan(minimum)
  })

  it('is the number typed for a stat that is no percentage', () => {
    const [{ minimum, path }] = minimums({ '["basic","eleMas"]': typed(200) })
    expect(path).toEqual(['basic', 'eleMas'])
    expect(minimum).toBeCloseTo(200, 6)
    expect(199.99).toBeLessThan(minimum)
  })

  it('is left out when it is turned off, or the character has no such stat', () => {
    expect(
      minimums({
        '["basic","enerRech_"]': typed(180, true),
        '["basic","hydro_dmg_"]': typed(46.6),
      })
    ).toEqual([])
  })
})
