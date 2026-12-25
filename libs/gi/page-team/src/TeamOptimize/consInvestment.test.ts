import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it, vi } from 'vitest'
import {
  comparisonScorer,
  investmentAllocationCounts,
  investmentAllocations,
  investmentStateKey,
  planInvestments,
} from './consInvestment'

const spreads = (room: number[], cost: number) =>
  investmentAllocations(room, [], cost).map((a) => a.consDelta)

describe('constellation investment', () => {
  it('lists every way to spend a cost within each member’s room', () => {
    expect(spreads([2, 0, 1], 2)).toEqual([
      [1, 0, 1],
      [2, 0, 0],
    ])
    expect(spreads([6, 6, 6, 6], 12)).toHaveLength(231)
    expect(spreads([1, 1], 3)).toEqual([])
  })

  it('finds each cost’s best from the members alone, playing only the close ones', async () => {
    // four members from C0: each constellation's gain alone, and a team where two members'
    // constellations do more together than apart (a buffer's and a carry's)
    const gain = [
      [0, 0.02, 0.15, 0.16, 0.2, 0.21, 0.4],
      [0, 0.08, 0.1, 0.11, 0.12, 0.13, 0.14],
      [0, 0.01, 0.01, 0.02, 0.02, 0.03, 0.05],
      [0, 0.05, 0.06, 0.07, 0.15, 0.16, 0.3],
    ]
    const BASE = 1000
    const truth = (cons: number[]) =>
      BASE *
      cons.reduce((p, c, i) => p * (1 + gain[i][c]), 1) *
      (cons[0] >= 2 && cons[1] >= 1 ? 1.03 : 1)
    const evaluated: string[] = []
    const found = (
      await planInvestments({
        maxCons: [6, 6, 6, 6],
        maxBudget: 24,
        topK: 1,
        baseCons: [0, 0, 0, 0],
        baseDps: BASE,
        evaluate: async ({ cons }) => {
          evaluated.push(cons.join())
          return { dps: truth(cons) }
        },
      })
    )?.bestByCost
    expect(found).toHaveLength(25)
    for (const best of found!) {
      const all = spreads([6, 6, 6, 6], best.cost).map(truth)
      expect(best.dps).toBeCloseTo(Math.max(...all), 6)
      expect(best.cons.reduce((a, b) => a + b, 0)).toBe(best.cost)
    }
    // The original bound counts combinations separately from the 24 standalone gains.
    expect(evaluated.length - 24).toBeLessThan(100)
    expect(new Set(evaluated).size).toBe(evaluated.length)
  })

  it('starts from the run’s constellations and stops at C6 for everyone', async () => {
    const found = (
      await planInvestments({
        maxCons: [6, 6, 6, 6],
        maxBudget: 24,
        topK: 1,
        baseCons: [6, 5, 6, 4],
        baseDps: 100,
        evaluate: async ({ cons }) => ({
          dps: 100 + cons[1] * 2 + cons[3] * 4 - 30,
        }),
      })
    )?.bestByCost
    expect(found?.map((x) => x.cost)).toEqual([0, 1, 2, 3])
    expect(found?.[0].cons).toEqual([6, 5, 6, 4])
    expect(found?.[3].cons).toEqual([6, 6, 6, 6])
  })

  it('enumerates allocations across both constellations and R1 signature weapons', () => {
    const allocs = investmentAllocations([2, 1], [1, 0], 2)
    const keys = allocs
      .map((a) => `${a.consDelta.join(',')}|${a.sigDelta.join('')}`)
      .sort()
    expect(keys).toEqual([
      '0,1|10', // M0 R1 + M1 C+1
      '1,0|10', // M0 C+1 + M0 R1
      '1,1|00', // M0 C+1 + M1 C+1
      '2,0|00', // M0 C+2
    ])
  })

  it('spends pulls on signature refinements one at a time up to R5', () => {
    const keys = investmentAllocations([1, 0], [2, 1], 2)
      .map((a) => `${a.consDelta.join(',')}|${a.sigDelta.join('')}`)
      .sort()
    expect(keys).toEqual([
      '0,0|11', // M0 +1 refinement + M1 +1 refinement
      '0,0|20', // M0 +2 refinements
      '1,0|01',
      '1,0|10',
    ])
    const consRoom = [6, 6, 3, 0]
    const sigRoom = [4, 5, 0, 5]
    const counts = investmentAllocationCounts(consRoom, sigRoom, 29)
    counts.forEach((count, cost) =>
      expect(investmentAllocations(consRoom, sigRoom, cost)).toHaveLength(count)
    )
    expect(counts.reduce((a, b) => a + b, 0)).toBe(7 * 7 * 4 * 5 * 6 * 6)
  })

  it('ranks top-K paths per budget X across constellations, R1 signatures, and synergy while reusing cache', async () => {
    const consGain = [
      [0, 0.12, 0.3, 0.34, 0.4, 0.44, 0.7], // Carry
      [0, 0.14, 0.2, 0.22, 0.25, 0.27, 0.35], // Support
      [0, 0.02, 0.04, 0.05, 0.06, 0.07, 0.1], // Locked/excluded
    ]
    const sigGain = [0.18, 0.08, 0]
    const BASE = 100_000
    const truth = (cons: number[], sig: number[]) =>
      BASE *
      cons.reduce(
        (p, c, i) => p * (1 + consGain[i][c]) * (sig[i] ? 1 + sigGain[i] : 1),
        1
      ) *
      (cons[0] >= 1 && sig[0] ? 1.02 : 1)

    const baseDps = truth([0, 0, 6], [0, 0, 0])
    const cache = new Map<string, { dps: number }>()
    let calls = 0
    const plan = await planInvestments({
      baseCons: [0, 0, 6],
      maxCons: [6, 6, 6], // member 2 already C6 (0 room)
      maxSig: [1, 1, 0],
      baseDps,
      maxBudget: 3,
      topK: 4,
      cache,
      evaluate: async (state) => {
        calls++
        return { dps: truth(state.cons, state.sig) }
      },
    })

    expect(plan).toBeTruthy()
    expect(plan!.maxBudget).toBe(3)
    expect(plan!.bestByCost.map((p) => p.cost)).toEqual([0, 1, 2, 3])

    // At +1 pull: Carry R1 (+18%) beats Support C1 (+14%) beats Carry C1 (+12%) beats Support R1 (+8%)
    const at1 = plan!.byBudget[1]
    expect(at1).toHaveLength(4)
    expect(at1[0].sig).toEqual([1, 0, 0])
    expect(at1[0].gainPct).toBeCloseTo(0.18, 4)
    expect(at1[1].cons).toEqual([0, 1, 6])
    expect(at1[2].cons).toEqual([1, 0, 6])
    expect(at1[3].sig).toEqual([0, 1, 0])

    // At +2 pulls: Carry R1 + Support C1 (1.18 * 1.14 = 1.3452) vs Carry C1+R1 (1.12 * 1.18 * 1.02 = 1.3480)
    const at2 = plan!.byBudget[2]
    expect(at2[0].cons).toEqual([1, 0, 6])
    expect(at2[0].sig).toEqual([1, 0, 0])
    expect(at2[0].gainPerPull).toBeCloseTo(at2[0].gainPct / 2, 6)

    // At +3 pulls: Carry C2 + Carry R1 (1.30 * 1.18 * 1.02 = 1.56468)
    const at3 = plan!.byBudget[3]
    expect(at3[0].cons).toEqual([2, 0, 6])
    expect(at3[0].sig).toEqual([1, 0, 0])
    expect(at3[0].dps).toBeCloseTo(truth([2, 0, 6], [1, 0, 0]), 4)

    // Re-running with the same cache & budget does 0 new evaluations!
    const callsBefore = calls
    const cachedPlan = await planInvestments({
      baseCons: [0, 0, 6],
      maxCons: [6, 6, 6],
      maxSig: [1, 1, 0],
      baseDps,
      maxBudget: 3,
      topK: 4,
      cache,
      evaluate: async (state) => {
        calls++
        return { dps: truth(state.cons, state.sig) }
      },
    })
    expect(calls).toBe(callsBefore)
    expect(investmentStateKey(cachedPlan!.byBudget[3][0])).toBe(
      investmentStateKey(at3[0])
    )
  })

  it('ranks a path that misses a requirement after the ones that meet them', async () => {
    // the carry's signature adds the most damage but leaves a requirement unmet
    const plan = await planInvestments({
      baseCons: [0, 0],
      maxCons: [6, 6],
      maxSig: [1, 0],
      baseDps: 100,
      maxBudget: 1,
      topK: 1,
      most: 2,
      evaluate: async ({ cons, sig }) =>
        sig[0]
          ? { dps: 200, unmet: true }
          : { dps: 100 + cons[0] * 10 + cons[1] * 5 },
    })
    expect(plan!.singles.sig[0][1].unmet).toBe(true)
    expect(plan!.byBudget[1][0].cons).toEqual([1, 0])
    expect(plan!.byBudget[1][0].unmet).toBeFalsy()
    expect(plan!.bestByCost[1].dps).toBe(110)
  })

  it('does not hold a requirement the starting team already misses against an upgrade', async () => {
    // The first member is short from the start and only its own signature mends that, for less damage.
    // The second's signature leaves it short too.
    const plan = await planInvestments({
      baseCons: [0, 0],
      maxCons: [0, 1],
      maxSig: [1, 1],
      baseDps: 100,
      basePoint: {
        team: 100,
        members: {},
        builds: {},
        unmet: true,
        unmetMembers: ['Baizhu'],
      },
      maxBudget: 2,
      topK: 5,
      evaluate: async ({ cons, sig }) => {
        const unmetMembers: CharacterKey[] = [
          ...(sig[0] ? [] : (['Baizhu'] as const)),
          ...(sig[1] ? (['YaeMiko'] as const) : []),
        ]
        return {
          dps: 100 - sig[0] + cons[1] * 13 + sig[1] * 20,
          unmet: unmetMembers.length > 0,
          unmetMembers,
        }
      },
    })
    expect(
      plan!.byBudget[1].map(({ dps, newlyUnmet }) => [dps, !!newlyUnmet])
    ).toEqual([
      [113, false],
      [99, false],
      [120, true],
    ])
    expect(plan!.byBudget[1][0].unmetMembers).toEqual(['Baizhu'])
    expect(plan!.bestByCost.map(({ dps }) => dps)).toEqual([100, 113, 112])
  })

  it('commits identical interaction winners with different pool widths, completion orders and cached extras', async () => {
    const baseCons = [5, 5, 5, 5]
    const maxCons = [6, 6, 6, 6]
    const run = (
      concurrency: number,
      cache = new Map<string, { dps: number }>(),
      most = 6
    ) =>
      planInvestments({
        baseCons,
        maxCons,
        baseDps: 100,
        maxBudget: 2,
        concurrency,
        most,
        cache,
        evaluate: async ({ cons }) => {
          await new Promise((r) => setTimeout(r, cons[0] === 6 ? 3 : 0))
          return {
            dps:
              cons[2] === 6 && cons[3] === 6
                ? 200
                : cons.reduce(
                    (v, c, i) => (c === 6 ? v * [1.4, 1.3, 1.1, 1][i] : v),
                    100
                  ),
          }
        },
      })
    const cache = new Map<string, { dps: number }>()
    const one = await run(1, cache)
    expect(one?.bestByCost[2].dps).toBe(200)
    expect(await run(2)).toEqual(one)
    expect(await run(4)).toEqual(one)
    expect(await run(2, cache)).toEqual(one)
    const narrow = await run(1, undefined, 2)
    expect(narrow?.bestByCost[2].dps).toBeCloseTo(182)
    expect(await run(4, cache, 2)).toEqual(narrow)
    expect(narrow?.coverage[2]).toEqual({ evaluated: 2, total: 6 })
    expect(one?.coverage[2]).toEqual({ evaluated: 6, total: 6 })
  })

  it('publishes +1 before starting +2 and leaves the first snapshot unchanged', async () => {
    const controller = new AbortController()
    const seen: number[] = []
    const plan = await planInvestments({
      baseCons: [0],
      maxCons: [6],
      baseDps: 100,
      maxBudget: 3,
      isCancelled: () => controller.signal.aborted,
      evaluate: async ({ cons }) => {
        seen.push(cons[0])
        return { dps: 100 + cons[0] }
      },
      onPartial: (partial) => {
        expect(Object.keys(partial.singles.cons[0])).toEqual(['1'])
        controller.abort()
      },
    })
    expect(seen).toEqual([1])
    expect(plan).toBeUndefined()
  })

  it('verifies every remaining allocation on request and reports unmet leaders as diagnostic', async () => {
    const cache = new Map<string, { dps: number; unmet: boolean }>()
    const options = {
      baseCons: [0, 0],
      maxCons: [6, 6],
      maxSig: [5, 5],
      baseDps: 100,
      maxBudget: 3,
      cache,
      evaluate: async ({ cons, sig }: { cons: number[]; sig: number[] }) => ({
        dps: 100 + cons[0] + sig[1],
        unmet: true,
      }),
    }
    const quick = await planInvestments(options)
    expect(quick?.coverage[3].evaluated).toBeLessThan(20)
    const verified = await planInvestments({
      ...options,
      most: Number.POSITIVE_INFINITY,
    })
    expect(verified?.coverage[3]).toEqual({ evaluated: 20, total: 20 })
    expect(cache.size).toBe(34)
    expect(verified?.bestByCost.slice(1).every((row) => row.unmet)).toBe(true)
    expect(await planInvestments(options)).toEqual(quick)
  })

  it('executes single upgrades and combination waves in parallel when concurrency > 1', async () => {
    const consGain = [
      [0, 0.14, 0.28, 0.35],
      [0, 0.11, 0.22, 0.27],
      [0, 0.08, 0.15, 0.2],
    ]
    const BASE = 100_000
    const truth = (cons: number[], sig: number[]) =>
      BASE *
      cons.reduce(
        (p, c, i) => p * (1 + consGain[i][c]) * (sig[i] ? 1.12 : 1),
        1
      )

    let inFlight = 0
    let maxInFlight = 0
    const plan = await planInvestments({
      baseCons: [0, 0, 0],
      maxCons: [3, 3, 3],
      maxSig: [1, 1, 0],
      baseDps: BASE,
      maxBudget: 3,
      topK: 4,
      concurrency: 4,
      evaluate: async (state) => {
        inFlight++
        maxInFlight = Math.max(maxInFlight, inFlight)
        await new Promise((r) => setTimeout(r, 5))
        inFlight--
        return { dps: truth(state.cons, state.sig) }
      },
    })

    expect(maxInFlight).toBeGreaterThanOrEqual(3)
    expect(plan?.byBudget[3][0].dps).toBeCloseTo(truth([2, 0, 0], [1, 0, 0]), 4)
  })

  it('weighs each signature refinement against constellations from the one a member already has', async () => {
    // member 0 already holds its signature at R1, member 1 has none
    const consGain = [
      [0, 0.05, 0.3, 0.32, 0.35, 0.37, 0.5],
      [0, 0.03, 0.04, 0.05, 0.06, 0.07, 0.08],
    ]
    const refGain = [
      [0, 0.1, 0.14, 0.18, 0.22, 0.26],
      [0, 0.09, 0.15, 0.2, 0.24, 0.27],
    ]
    const truth = (cons: number[], sig: number[]) =>
      1000 *
      cons.reduce(
        (p, c, i) => p * (1 + consGain[i][c]) * (1 + refGain[i][sig[i]]),
        1
      )
    const signatures: number[] = []
    const plan = await planInvestments({
      baseCons: [0, 0],
      maxCons: [6, 6],
      baseSig: [1, 0],
      maxSig: [5, 5],
      baseDps: truth([0, 0], [1, 0]),
      maxBudget: 30,
      topK: 3,
      evaluate: async (state) => {
        signatures.push(Math.max(...state.sig))
        return { dps: truth(state.cons, state.sig) }
      },
    })
    expect(plan?.maxBudget).toBe(6 + 6 + 4 + 5)
    expect(plan?.base.sig).toEqual([1, 0])
    expect(Object.keys(plan!.singles.sig[0]).map(Number)).toEqual([2, 3, 4, 5])
    expect(Object.keys(plan!.singles.sig[1]).map(Number)).toEqual([
      1, 2, 3, 4, 5,
    ])
    expect(Math.max(...signatures)).toBe(5)
    for (const best of plan!.bestByCost.slice(1)) {
      let most = 0
      for (const { consDelta, sigDelta } of investmentAllocations(
        [6, 6],
        [4, 5],
        best.cost
      ))
        most = Math.max(most, truth(consDelta, [1 + sigDelta[0], sigDelta[1]]))
      expect(best.dps).toBeCloseTo(most, 6)
      expect(best.sig[0]).toBeGreaterThanOrEqual(1)
    }
  })

  it('still finds the best spends when there are too many allocations to list', async () => {
    const gain = (i: number, x: number) => Math.log1p(x * (0.05 + 0.02 * i))
    const truth = (cons: number[], sig: number[]) =>
      1000 *
      Math.exp(
        cons.reduce((p, c, i) => p + gain(i, c) + gain(i + 1, sig[i]) * 0.6, 0)
      )
    const consRoom = [6, 6, 6, 6]
    const sigRoom = [5, 5, 5, 5]
    expect(
      Math.max(...investmentAllocationCounts(consRoom, sigRoom, 44))
    ).toBeGreaterThan(5000)
    const plan = await planInvestments({
      baseCons: [0, 0, 0, 0],
      maxCons: [6, 6, 6, 6],
      maxSig: [5, 5, 5, 5],
      baseDps: 1000,
      maxBudget: 24,
      evaluate: async (state) => ({ dps: truth(state.cons, state.sig) }),
    })
    for (const cost of [8, 16, 24]) {
      let most = 0
      for (const { consDelta, sigDelta } of investmentAllocations(
        consRoom,
        sigRoom,
        cost
      ))
        most = Math.max(most, truth(consDelta, sigDelta))
      expect(plan!.bestByCost[cost].dps).toBeCloseTo(most, 6)
    }
  })

  it('never ranks a cost below the one under it when a pull more can repeat its best', async () => {
    // additive gains: the members' own gains multiplied overshoot every combination, so the
    // estimates reach for far ones and pass over the best below with a pull more
    const gain = [
      [0, 5, 10, 15, 20, 25, 120],
      [0, 30, 35, 40, 45, 50, 55],
      [0, 28, 33, 38, 43, 48, 53],
      [0, 26, 31, 36, 41, 46, 51],
    ]
    const truth = (cons: number[]) =>
      100 + cons.reduce((s, c, i) => s + gain[i][c], 0)
    for (const most of [2, 3]) {
      const plan = await planInvestments({
        baseCons: [0, 0, 0, 0],
        maxCons: [6, 6, 6, 6],
        baseDps: 100,
        maxBudget: 24,
        most,
        evaluate: async ({ cons }) => ({ dps: truth(cons) }),
      })
      const rows = plan!.bestByCost
      expect(rows).toHaveLength(25)
      rows
        .slice(1)
        .forEach((row, i) =>
          expect(row.dps).toBeGreaterThanOrEqual(rows[i].dps)
        )
    }
  })

  it('measures a pull more again from the builds of the best below when its search fell short', async () => {
    // [6, 6] searched on its own finds weaker builds than [6, 5] already has
    const froms: string[] = []
    const plan = await planInvestments({
      baseCons: [5, 5],
      maxCons: [6, 6],
      baseDps: 100,
      maxBudget: 2,
      evaluate: async ({ cons }, from) => {
        if (from) froms.push(`${cons.join()}<${from.cons.join()}`)
        const full = cons[0] === 6 && cons[1] === 6
        return {
          dps:
            full && !from ? 90 : 100 + (cons[0] - 5) * 30 + (cons[1] - 5) * 20,
        }
      },
    })
    expect(plan!.bestByCost.map((row) => row.dps)).toEqual([100, 130, 150])
    expect(froms).toEqual(['6,6<6,5'])
    expect(plan!.coverage[2]).toEqual({ evaluated: 1, total: 1 })
  })

  it('starts a KQM step up from the builds the state below found', async () => {
    const keys: CharacterKey[] = ['Furina', 'Yelan']
    const builds = (tag: string) =>
      Object.fromEntries(keys.map((ck) => [ck, { tag }])) as never
    const evaluate = vi.fn(async (job: { cons: Record<string, number> }) => ({
      team: 100 + Object.values(job.cons).reduce((a, b) => a + b, 0),
      members: {},
      builds: builds(JSON.stringify(job.cons)),
    }))
    const scorer = (kqm: boolean) =>
      comparisonScorer({
        run: { evaluate } as never,
        keys,
        baseCons: [0, 0],
        baseSig: [0, 0],
        cache: new Map(),
        kqm,
        resolve: () => ({ isAuto: false }),
        autoLabel: () => '',
        inherit: () => {},
      })
    const { evaluate: kqmEval } = scorer(true)
    const below = { cons: [1, 1], sig: [0, 0] }
    await kqmEval(below)
    await kqmEval({ cons: [2, 1], sig: [0, 0] }, below)
    expect(evaluate.mock.calls[1][0]).toMatchObject({
      start: builds(JSON.stringify({ Furina: 1, Yelan: 1 })),
    })
    // (inventory runs keep their own gear: nothing to start from)
    evaluate.mockClear()
    const { evaluate: invEval } = scorer(false)
    await invEval(below)
    await invEval({ cons: [2, 1], sig: [0, 0] }, below)
    expect(evaluate.mock.calls[1][0]).toMatchObject({ start: undefined })
  })
})
