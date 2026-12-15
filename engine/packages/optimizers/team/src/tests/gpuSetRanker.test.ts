import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import type {
  ArtifactBuildData,
  ArtifactsBySlot,
} from '@genshin-optimizer/gi/solver'
import { dynRead } from '@genshin-optimizer/gi/wr'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { createSolveCoverage } from '../solveCoverage'

const jobs: {
  claimHelpers: (requested: number) => number
  finish: () => void
}[] = []
const destroyGpu = vi.fn()
const runs: { exhaustive?: boolean }[] = []

const slotArts = (id: string, er: number) =>
  Object.fromEntries(
    allArtifactSlotKeys.map((slot) => [
      slot,
      [{ id: `${slot}${id}`, set: 'GladiatorsFinale', values: { er } }],
    ])
  ) as unknown as ArtifactsBySlot['values']

let initStatus: typeof import('../runSolver.js')['initStatus']
let teamOptSolver: typeof import('../runSolver.js')['teamOptSolver']

beforeAll(async () => {
  vi.resetModules()
  vi.doMock('@genshin-optimizer/gi/solver-tc', () => ({
    compactArtifacts: (): ArtifactsBySlot => {
      const a = slotArts('a', 0.2)
      const b = slotArts('b', 0.3)
      return {
        base: { er: 0 },
        values: Object.fromEntries(
          allArtifactSlotKeys.map((slot) => [slot, [...a[slot], ...b[slot]]])
        ) as ArtifactsBySlot['values'],
      }
    },
  }))
  vi.doMock('@genshin-optimizer/gi/solver', async (orig) => {
    const actual = (await orig()) as Record<string, unknown>
    const pick = (subset: ArtifactsBySlot, suffix: string) =>
      allArtifactSlotKeys.map(
        (slot) =>
          subset.values[slot].find((a) =>
            a.id.endsWith(suffix)
          ) as ArtifactBuildData
      )
    return {
      ...actual,
      optimizerGpuSupported: () => true,
      GOSolver: class {
        constructor(
          _problem: unknown,
          _status: unknown,
          _limit: number,
          private options: { claimHelpers: (requested: number) => number }
        ) {}
        private reject?: (reason: unknown) => void
        solve() {
          return new Promise((resolve, reject) => {
            this.reject = reject
            jobs.push({
              claimHelpers: this.options.claimHelpers,
              finish: () => resolve([]),
            })
          })
        }
        cancel(reason: unknown) {
          this.reject?.(reason)
        }
      },
      GPUSolver: {
        create: async () => ({
          destroy: destroyGpu,
          run: async (
            subset: ArtifactsBySlot,
            _threshold: number,
            _progress: unknown,
            _collect: boolean,
            _background: boolean,
            options: { exhaustive?: boolean }
          ) => {
            runs.push(options)
            // a build that meets the ER requirement in f32 but not in f64 wins the first sweep and
            // cuts the second above the build that does meet it
            const nearMiss = {
              arts: pick(subset, 'a'),
              values: [100, 0.9999995],
            }
            const meets = { arts: pick(subset, 'b'), values: [80, 1.5] }
            return options.exhaustive
              ? {
                  ok: true,
                  tested: 2,
                  failed: 0,
                  candidates: [nearMiss, meets],
                }
              : {
                  ok: true,
                  tested: 2,
                  failed: 0,
                  candidates: [nearMiss],
                  raised: true,
                }
          },
        }),
      },
    }
  })
  ;({ initStatus, teamOptSolver } = await import('../runSolver.js'))
})

afterAll(() => {
  vi.doUnmock('@genshin-optimizer/gi/solver-tc')
  vi.doUnmock('@genshin-optimizer/gi/solver')
  vi.resetModules()
})

describe('the WebGPU set ranker', () => {
  it('sweeps again from the threshold when its cut left out every build that meets the requirements', async () => {
    const solver = teamOptSolver(initStatus(), 1, () => {})
    const ranker = await solver.createSetRanker!({
      arts: [] as ICachedArtifact[],
      objective: dynRead('er'),
      constraints: [{ value: dynRead('er'), min: 1 }],
      exclusion: {},
      mainStatAssumptionLevel: 0,
    })
    expect(ranker).toBeDefined()
    const arts = allArtifactSlotKeys.flatMap((slot) =>
      ['a', 'b'].map((id) => ({ id: `${slot}${id}` }) as ICachedArtifact)
    )
    const found = await ranker!.solveMixed(arts, [])
    expect(found).toEqual({
      value: 80,
      artifactIds: allArtifactSlotKeys.map((slot) => `${slot}b`),
    })
    expect(runs.map((r) => !!r.exhaustive)).toEqual([false, true])
    ranker!.destroy()
  })

  it('releases a cancelled GPU ranker once, including a pending creation', async () => {
    destroyGpu.mockClear()
    let stop: (() => void) | undefined
    const solver = teamOptSolver(initStatus(), 1, (cancel) => {
      stop = cancel
    })
    const input = {
      arts: [],
      objective: dynRead('er'),
      constraints: [],
      exclusion: {},
      mainStatAssumptionLevel: 0,
    }
    const pending = solver.createSetRanker!(input)
    stop!()
    await expect(pending).rejects.toThrow('Team optimization cancelled')
    expect(stop).toBeUndefined()
    expect(destroyGpu).toHaveBeenCalledTimes(1)
    const ready = await solver.createSetRanker!(input)
    stop!()
    ready!.destroy()
    expect(stop).toBeUndefined()
    expect(destroyGpu).toHaveBeenCalledTimes(2)
  })
})

describe('concurrent weapon searches', () => {
  const input = {
    characterKey: 'Fischl' as const,
    arts: [],
    objective: dynRead('er'),
    constraints: [],
    exclusion: {},
    mainStatAssumptionLevel: 0,
  }
  it('leaves a core free on the page even if the worker setting is higher', async () => {
    vi.stubGlobal('navigator', { hardwareConcurrency: 2 })
    vi.stubGlobal('document', {})
    try {
      const solve = teamOptSolver(initStatus(), 8, () => {}, {
        responsive: true,
      })
      const first = solve(input)
      const second = solve(input)
      expect(jobs).toHaveLength(1)
      jobs[0].finish()
      await first
      expect(jobs).toHaveLength(2)
      jobs[1].finish()
      await second
    } finally {
      jobs.length = 0
      vi.unstubAllGlobals()
    }
  })

  it('shares the CPU cap across leads and helpers and releases slots after cancellation', async () => {
    vi.stubGlobal('navigator', { hardwareConcurrency: 8 })
    try {
      let stop: (() => void) | undefined
      const solve = teamOptSolver(initStatus(), 4, (cancel) => {
        stop = cancel
      })
      const first = solve(input)
      const second = solve(input)
      expect(jobs).toHaveLength(2)
      expect(jobs[0].claimHelpers(3)).toBe(2)
      expect(jobs[1].claimHelpers(3)).toBe(0)
      const third = solve(input)
      expect(jobs).toHaveLength(2)
      jobs[0].finish()
      await first
      expect(jobs).toHaveLength(3)
      expect(jobs[2].claimHelpers(3)).toBe(2)
      const queued = solve(input)
      stop!()
      const results = await Promise.allSettled([second, third, queued])
      expect(results.map((r) => r.status)).toEqual([
        'rejected',
        'rejected',
        'rejected',
      ])
      expect(jobs).toHaveLength(3)
      expect(stop).toBeUndefined()
      const next = solve(input)
      expect(jobs[3].claimHelpers(3)).toBe(3)
      jobs[3].finish()
      await next
    } finally {
      jobs.length = 0
      vi.unstubAllGlobals()
    }
  })
})

describe('GPU coverage within one team search', () => {
  const arts = allArtifactSlotKeys.map(
    (slotKey) => ({ slotKey, id: `${slotKey}a` }) as ICachedArtifact
  )
  const objective = dynRead('atk')
  const minimum = { value: dynRead('er'), min: 1 }
  const request = (floor: number) => ({
    characterKey: 'Fischl' as const,
    arts,
    objective,
    constraints: [minimum, { value: objective, min: floor }],
    exclusion: {},
    mainStatAssumptionLevel: 0,
  })
  const prepared = { base: {}, values: slotArts('a', 1) }
  const all = new Set(arts.map((a) => a.id))

  it('takes the intersection of the actual GPU pool and the next pool, including exchanges', () => {
    const plan = createSolveCoverage()
    const previous = plan(request(5))!
    expect(previous.covered).toBeUndefined()
    expect(plan(request(20))?.covered).toBeUndefined()
    previous.completed(prepared, 10)
    expect(plan(request(10 + 1e-8))?.covered).toEqual(all)
    const next = [{ ...arts[0] }, ...arts.slice(1), { ...arts[0], id: 'fresh' }]
    expect(plan({ ...request(11), arts: next })?.covered).toEqual(
      new Set(arts.slice(1).map((a) => a.id))
    )
    const other = createSolveCoverage()
    expect(other(request(11))?.covered).toBeUndefined()
  })

  it('preserves ties, lower floors and near-equal scores and invalidates changes to search inputs', () => {
    const plan = createSolveCoverage()
    plan(request(5))!.completed(prepared, 10)
    for (const n of [4, 5, 10, 10 + 1e-12])
      expect(plan(request(n))?.covered).toBeUndefined()
    const input = request(11)
    expect(
      plan({ ...input, objective: dynRead('em') })?.covered
    ).toBeUndefined()
    expect(plan({ ...input, characterKey: 'Amber' })?.covered).toBeUndefined()
    expect(
      plan({ ...input, mainStatAssumptionLevel: 20 })?.covered
    ).toBeUndefined()
    expect(
      plan({
        ...input,
        constraints: [{ ...minimum, min: 2 }, input.constraints[1]],
      })?.covered
    ).toBeUndefined()
    expect(plan({ ...input, exclusion: { rainbow: [2] } })).toBeUndefined()
    expect(plan({ ...input, topN: 2 })).toBeUndefined()
    expect(plan({ ...input, background: true })).toBeUndefined()
    expect(plan(request(11))?.covered).toEqual(all)
  })

  it('reuses a proven miss only for the same or higher floor and isolates overlapping weapon searches', () => {
    const plan = createSolveCoverage()
    const run = plan(request(10))!
    const alternate = dynRead('em')
    const other = plan({
      ...request(10),
      objective: alternate,
      constraints: [{ value: alternate, min: 10 }],
    })!
    other.completed(prepared, 12)
    expect(plan(request(15))?.covered).toBeUndefined()
    run.completed(prepared, undefined)
    expect(plan(request(9))?.covered).toBeUndefined()
    expect(plan(request(10))?.covered).toEqual(all)
    expect(plan(request(11))?.covered).toEqual(all)
    expect(other.covered).toBeUndefined()
  })
})
