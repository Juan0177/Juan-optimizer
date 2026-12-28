/** What a member's builds trade between damage and a requirement, against every build there is */
import { beforeEach, describe, expect, it } from 'vitest'
import { tradesOf } from '../pieceTrades'
import type { SetPlan } from '../setPlans'
import { NO_SETS } from '../setPlans'
import { clearTeamOptSolveMemo } from '../solveMemo'
import type { Look } from '../teamLooks'
import type { Wearer } from '../wearers'
import { searchParts } from './searchParts'
import { smallTeam, statFilter } from './smallTeam'

/** A step of the requirement, as finely as builds are told apart by it */
const STEP = 0.0025
const INEFFA = 1

function lookOf(seed: number, plan?: SetPlan) {
  const small = smallTeam(seed, {
    spare: 3,
    configs: { Ineffa: { statFilters: statFilter('enerRech_', 160) } },
  })
  const { whole } = small
  const { createStand, looks } = searchParts(small)
  const stand = createStand({
    arms: whole.armsNow,
    team: whole.from,
    plans: whole.from.map((_, m) => (m === INEFFA ? plan : undefined)),
  })
  const { look, start, wearer } = stand.homes[INEFFA]
  looks.takeSlopes(wearer, look, start)
  return { look, wearer, taken: stand.takenFor(INEFFA) }
}
/** Every build with the sets of a look, as its slopes tell it */
function* buildsOf(
  { from, sets }: Wearer,
  { base, gains, needGains, plan, spare }: Look,
  without?: Uint8Array
) {
  const rowsIn = (s: number) =>
    Array.from({ length: from[s + 1] - from[s] }, (_, i) => from[s] + i).filter(
      (r) => !without?.[r]
    )
  let builds: number[][] = [[]]
  for (let s = 0; s < 5; s++)
    builds = builds.flatMap((rows) => rowsIn(s).map((r) => [...rows, r]))
  const sum = (row: Float64Array, rows: readonly number[], start: number) =>
    rows.reduce((total, r) => total + row[r], start)
  for (const rows of builds) {
    const countOf = (set: number) => rows.filter((r) => sets[r] === set).length
    if (plan.a >= 0 && countOf(plan.a) < plan.n) continue
    if (plan.b >= 0 && countOf(plan.b) < 2) continue
    yield {
      rows,
      worth: sum(gains, rows, base),
      spare: sum(needGains[0], rows, spare[0]),
    }
  }
}

beforeEach(() => clearTeamOptSolveMemo())

describe('the builds between the most of a requirement and the most damage', () => {
  const plans: [string, SetPlan][] = [
    ['any sets', NO_SETS],
    ['a 4-piece set', { a: 0, n: 4, b: -1 }],
    ['two 2-piece sets', { a: 0, n: 2, b: 1 }],
  ]
  for (const [name, plan] of plans)
    it(`leave out none that is better in both: ${name}`, () => {
      for (const seed of [1, 2, 3]) {
        const { look, taken, wearer } = lookOf(seed, plan)
        for (const without of [undefined, taken]) {
          const trades = tradesOf(wearer, look, 0, { without })
          const all = [...buildsOf(wearer, look, without)]
          expect(!!trades.length).toBe(!!all.length)
          const names = new Set(all.map(({ rows }) => rows.join()))
          for (const { rows, spare, worth } of trades) {
            expect(names).toContain(rows.join())
            const same = all.find((one) => one.rows.join() === rows.join())!
            expect(worth).toBeCloseTo(same.worth, 9)
            expect(spare).toBeCloseTo(same.spare, 9)
          }
          for (const one of all)
            expect(
              trades.some(
                ({ spare, worth }) =>
                  worth >= one.worth - 1e-9 && spare >= one.spare - 5 * STEP
              )
            ).toBe(true)
        }
      }
    })

  it('are only those that have what is asked for', () => {
    const { look, wearer } = lookOf(2)
    const all = [...buildsOf(wearer, look)]
    const spares = all.map(({ spare }) => spare).sort((a, b) => a - b)
    const from = spares[Math.floor(spares.length / 2)]
    const best = Math.max(
      ...all.filter(({ spare }) => spare >= from).map(({ worth }) => worth)
    )
    const trades = tradesOf(wearer, look, 0, { from })
    expect(
      Math.min(...trades.map(({ spare }) => spare))
    ).toBeGreaterThanOrEqual(from - 1e-9)
    expect(Math.max(...trades.map(({ worth }) => worth))).toBeCloseTo(best, 9)
    const than = best - 0.02
    for (const { worth } of tradesOf(wearer, look, 0, { from, than }))
      expect(worth).toBeGreaterThanOrEqual(than)
  })
})
