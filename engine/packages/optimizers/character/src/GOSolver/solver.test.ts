import { objKeyMap } from '@genshin-optimizer/common/util'
import {
  type ArtifactSetKey,
  allArtifactSlotKeys,
} from '@genshin-optimizer/gi/consts'
import type { ArtSetExclusion } from '@genshin-optimizer/gi/db'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import {
  dynRead,
  frac,
  max,
  min,
  precompute,
  prod,
  res,
  sum,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { afterEach, vi } from 'vitest'
import type {
  ArtifactBuildData,
  ArtifactsBySlot,
  PlotData,
  SolverBuild,
} from '../common.js'
import { filterArts, mergePlot } from '../common.js'
import { computeFullArtRange } from '../ranges.js'
import { artSetPerm, filterFeasiblePerm } from '../setPerm.js'
import type { WorkerCommand, WorkerResult } from '../type.js'
import { testing as kernelTesting } from './kernel.js'
import { solveLocal } from './local.js'
import { insideBin, PlotStore } from './plotStore.js'
import { preprocess } from './preprocess.js'
import { SolverWorker } from './SolverWorker.js'
import { initialItems, plotConfigFor } from './schedule.js'

/** Deterministic PRNG (mulberry32) */
function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const sets = [
  'GladiatorsFinale',
  'WanderersTroupe',
  'NoblesseOblige',
] as ArtifactSetKey[]
const [A, B, C] = sets
/** More sets (only A, B and C have bonuses): many allowed set combinations, i.e. packed work */
const manySets = [
  ...sets,
  'ViridescentVenerer',
  'EmblemOfSeveredFate',
  'CrimsonWitchOfFlames',
  'BlizzardStrayer',
] as ArtifactSetKey[]
const r = (key: string) => dynRead(key)

function makeArts(
  rand: () => number,
  perSlot: number,
  partial: boolean,
  setList = sets
): ArtifactsBySlot {
  let id = 0
  const keys = ['atk_', 'atk', 'cr', 'cd', 'er', 'em', 'dmg_', ...setList]
  const values = Object.fromEntries(
    allArtifactSlotKeys.map((slot) => {
      const list: ArtifactBuildData[] = []
      for (let i = 0; i < perSlot; i++) {
        const set = setList[Math.floor(rand() * setList.length)]
        const v: Record<string, number> = { [set]: 1 }
        // multiples of 1/16 keep sums exact, so plot bins are unambiguous
        const q = (x: number) => Math.round(x * 16) / 16
        if (rand() < 0.7) v['atk_'] = q(rand() * 0.5)
        if (rand() < 0.5) v['atk'] = Math.round(rand() * 300)
        if (rand() < 0.6) v['cr'] = q(rand() * 0.3)
        if (rand() < 0.6) v['cd'] = q(rand() * 0.6)
        if (rand() < 0.5) v['er'] = q(rand() * 0.5)
        if (rand() < 0.4) v['em'] = Math.round(rand() * 200)
        if (slot === 'goblet' && rand() < 0.5) v['dmg_'] = 0.466
        list.push({ id: `${slot}${id++}`, set, values: v })
      }
      if (partial) list.push({ id: '', values: {} })
      return [slot, list]
    })
  ) as ArtifactsBySlot['values']
  return { base: Object.fromEntries(keys.map((k) => [k, 0])), values }
}

/** A GI-shaped formula: multiplicative damage, crit cap, set bonuses, res shred, EM reaction */
function formula() {
  const atk = sum(prod(1000, sum(1, r('atk_'))), r('atk'))
  const critRate = min(max(r('cr'), 0), 1)
  const critMult = sum(1, prod(critRate, sum(0.5, r('cd'))))
  const dmgBonus = sum(
    1,
    r('dmg_'),
    threshold(r(A), 4, 0.35, 0),
    threshold(r(B), 2, 0.2, 0)
  )
  const enemyRes = res(sum(0.1, threshold(r(C), 4, -0.4, 0)))
  const reaction = prod(1200, sum(1, prod(2.78, frac(r('em'), 1400))))
  const target = sum(
    prod(atk, critMult, dmgBonus, enemyRes),
    prod(0.2, reaction)
  )
  const er = sum(1, r('er'), threshold(r(C), 2, 0.2, 0))
  return { target, er, critRate }
}

type Case = {
  seed: number
  perSlot: number
  topN: number
  exclusion: ArtSetExclusion
  partial?: boolean
  constraints?: 'er' | 'er+cr'
  plot?: boolean
  /** artifacts of 7 sets instead of 3 */
  manySets?: boolean
}

function bruteForce(
  arts: ArtifactsBySlot,
  nodes: OptNode[],
  mins: number[],
  exclusion: ArtSetExclusion,
  topN: number,
  withPlot: boolean
) {
  const f = precompute(nodes, arts.base, (x) => x.path[1], 5)
  const artSets = new Set(
    Object.values(arts.values).flatMap((l) => l.map((a) => a.set!))
  )
  const all: { value: number; plot?: number; ids: string[] }[] = []
  for (const filter of filterFeasiblePerm(
    artSetPerm(exclusion, artSets),
    arts
  )) {
    const lists = allArtifactSlotKeys.map(
      (s) => filterArts(arts, filter).values[s]
    )
    for (const a0 of lists[0])
      for (const a1 of lists[1])
        for (const a2 of lists[2])
          for (const a3 of lists[3])
            for (const a4 of lists[4]) {
              const out = f([a0, a1, a2, a3, a4])
              if (!mins.every((m, i) => m <= out[1 + i])) continue
              all.push({
                value: out[0],
                plot: withPlot ? out[1 + mins.length] : undefined,
                ids: [a0, a1, a2, a3, a4].map((a) => a.id).filter((x) => x),
              })
            }
  }
  all.sort((a, b) => b.value - a.value)
  return { top: all.slice(0, topN), all }
}

function close(a: number, b: number) {
  return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
}

function run(c: Case, opts: { workers: number; chunkSize?: number }) {
  const rand = rng(c.seed)
  const arts = makeArts(
    rand,
    c.perSlot,
    !!c.partial,
    c.manySets ? manySets : sets
  )
  const { target, er, critRate } = formula()
  const constraints: { value: OptNode; min: number }[] = []
  // 1.3125 is reachable exactly (stats are multiples of 1/16), so boundary builds must be kept
  if (c.constraints) constraints.push({ value: er, min: 1.3125 })
  if (c.constraints === 'er+cr') constraints.push({ value: critRate, min: 0.5 })
  const plotBase = c.plot ? er : undefined
  const setup = preprocess({
    arts,
    optimizationTarget: target,
    constraints,
    exclusion: c.exclusion,
    topN: c.topN,
    plotBase,
  })
  const result = solveLocal(setup, c.exclusion, opts)
  const nodes = [
    target,
    ...constraints.map((x) => x.value),
    ...(plotBase ? [plotBase] : []),
  ]
  const truth = bruteForce(
    arts,
    nodes,
    constraints.map((x) => x.min),
    c.exclusion,
    c.topN,
    !!c.plot
  )
  return { setup, result, truth, arts, nodes, constraints }
}

const cases: Case[] = [
  { seed: 1, perSlot: 9, topN: 5, exclusion: {} },
  { seed: 2, perSlot: 9, topN: 1, exclusion: {}, constraints: 'er' },
  { seed: 3, perSlot: 8, topN: 10, exclusion: {}, constraints: 'er+cr' },
  { seed: 4, perSlot: 9, topN: 5, exclusion: { [A]: [2], rainbow: [2, 4] } },
  { seed: 5, perSlot: 8, topN: 3, exclusion: { [B]: [2, 4] }, partial: true },
  {
    seed: 6,
    perSlot: 8,
    topN: 5,
    exclusion: {},
    constraints: 'er',
    plot: true,
  },
  {
    seed: 7,
    perSlot: 7,
    topN: 4,
    exclusion: { [C]: [4] },
    partial: true,
    plot: true,
  },
  {
    seed: 8,
    perSlot: 10,
    topN: 2,
    exclusion: { rainbow: [2, 4] },
    constraints: 'er+cr',
  },
  // many set combinations: most of the work is packed (see `SolverWorker.packItems`)
  {
    seed: 11,
    perSlot: 8,
    topN: 5,
    exclusion: { rainbow: [4] },
    manySets: true,
  },
  {
    seed: 12,
    perSlot: 8,
    topN: 3,
    exclusion: { [A]: [2], [B]: [4], rainbow: [2] },
    constraints: 'er',
    manySets: true,
  },
  {
    seed: 13,
    perSlot: 7,
    topN: 4,
    exclusion: { [C]: [2, 4], rainbow: [2, 4] },
    plot: true,
    manySets: true,
  },
  {
    seed: 14,
    perSlot: 8,
    topN: 1,
    exclusion: { rainbow: [2] },
    constraints: 'er+cr',
    partial: true,
    manySets: true,
  },
  // two 2-piece bonuses turned off; with mixed pieces too: every build wears 4 of a set
  { seed: 15, perSlot: 9, topN: 5, exclusion: { twoTwo: [2, 4] } },
  {
    seed: 16,
    perSlot: 8,
    topN: 4,
    exclusion: { twoTwo: [2, 4], rainbow: [2, 4] },
    constraints: 'er',
    manySets: true,
  },
  {
    seed: 17,
    perSlot: 7,
    topN: 3,
    exclusion: { twoTwo: [2, 4], [A]: [4] },
    partial: true,
    plot: true,
  },
  {
    seed: 18,
    perSlot: 8,
    topN: 5,
    exclusion: { twoTwo: [2, 4], rainbow: [2, 4], [B]: [2, 4] },
    constraints: 'er+cr',
    manySets: true,
  },
]
const schedules = [
  { workers: 1 },
  { workers: 3, chunkSize: 2_000 },
  { workers: 4, chunkSize: 150 },
]

describe('solver matches brute force', () => {
  for (const c of cases)
    for (const opts of schedules)
      test(`case ${c.seed} (top ${c.topN}${c.constraints ? `, ${c.constraints}` : ''}${c.plot ? ', plot' : ''}${c.partial ? ', partial' : ''}) with ${opts.workers} worker(s), chunk ${opts.chunkSize ?? 'auto'}`, () => {
        const { result, truth, arts, nodes, constraints } = run(c, opts)
        // same top-N values
        expect(result.builds.length).toBe(truth.top.length)
        result.builds.forEach((b, i) =>
          expect(close(b.value, truth.top[i].value)).toBe(true)
        )
        // every reported build exists, satisfies the constraints and has the reported value
        const f = precompute(nodes, arts.base, (x) => x.path[1], 5)
        const byId = new Map(
          allArtifactSlotKeys.flatMap((s) =>
            arts.values[s]
              .filter((a) => a.id)
              .map((a) => [a.id, { slot: s, art: a }] as const)
          )
        )
        const empty: { id: string; values: Record<string, number> } = {
          id: '',
          values: {},
        }
        const evaluate = (b: SolverBuild) => {
          const bySlot = new Map(
            b.artifactIds.map((id) => [byId.get(id)!.slot, byId.get(id)!.art])
          )
          expect(bySlot.size).toBe(b.artifactIds.length)
          return f(
            allArtifactSlotKeys.map(
              (s) => bySlot.get(s) ?? empty
            ) as Parameters<typeof f>[0]
          )
        }
        for (const b of result.builds) {
          const out = evaluate(b)
          expect(close(out[0], b.value)).toBe(true)
          constraints.forEach((x, i) =>
            expect(out[1 + i]).toBeGreaterThanOrEqual(x.min)
          )
        }
        // accounting: every build is either tested or skipped
        expect(result.tested + result.skipped).toBe(result.total)
        if (c.plot) {
          const scale = plotConfigFor(run(c, opts).setup)!.scale
          const truthPlot: PlotData = {}
          truth.all.forEach(
            (b, i) =>
              (truthPlot[i] = {
                value: b.value,
                plot: b.plot,
                artifactIds: b.ids,
              })
          )
          const expected = mergePlot([truthPlot], scale)
          const got = result.plotData!
          const keys = (p: PlotData) =>
            Object.keys(p)
              .map(Number)
              .sort((a, b) => a - b)
          expect(keys(got)).toEqual(keys(expected))
          for (const k of keys(expected))
            expect(close(got[k]!.value, expected[k]!.value)).toBe(true)
        }
      })
})

describe('packed work', () => {
  test('many small set combinations are packed, and every build is accounted for', () => {
    const rand = rng(21)
    const arts = makeArts(rand, 8, false, manySets)
    const { target, er } = formula()
    const exclusion: ArtSetExclusion = { rainbow: [4] }
    const setup = preprocess({
      arts,
      optimizationTarget: target,
      constraints: [{ value: er, min: 1.1875 }],
      exclusion,
      topN: 3,
    })
    const { items, total } = initialItems(setup.arts, exclusion)
    const { items: packed, skipped } = new SolverWorker(setup).packItems(items)
    expect(items.length).toBeGreaterThan(100)
    const packs = packed.filter((i) => i.pack)
    expect(packs.length).toBeGreaterThan(0)
    expect(packed.length).toBeLessThan(items.length / 10)
    // packs hold the items' builds: nothing lost or counted twice
    expect(packed.reduce((s, i) => s + i.count, 0) + skipped).toBe(total)
    for (const p of packs) {
      const { counts, ubs, idx } = p.pack!
      expect(idx.length).toBe(5 * counts.length)
      expect(counts.reduce((s, c) => s + c, 0)).toBe(p.count)
      expect(Math.max(...ubs)).toBe(p.ub)
    }
  })
})

describe('common fixes', () => {
  test('computeFullArtRange includes 0 for keys missing from some artifacts, with negative values', () => {
    const arts: ArtifactsBySlot = {
      base: { x: 0 },
      values: {
        flower: [
          { id: 'a', values: { x: -5 } },
          { id: 'b', values: {} },
          { id: 'c', values: { x: -3 } },
        ],
        plume: [{ id: 'd', values: {} }],
        sands: [{ id: 'e', values: {} }],
        goblet: [{ id: 'f', values: {} }],
        circlet: [{ id: 'g', values: {} }],
      },
    }
    expect(computeFullArtRange(arts)['x']).toEqual({ min: -5, max: 0 })
  })
  test('mergePlot bins nest exactly across scales', () => {
    const plot: PlotData = {}
    for (let i = 0; i < 5000; i++)
      plot[i] = { value: (i * 7919) % 1000, plot: i * 0.003, artifactIds: [] }
    const once = mergePlot([plot], 0.01)
    // re-merging an already merged plot must not change it
    expect(mergePlot([once], 0.01)).toEqual(once)
    expect(Object.keys(once).length).toBeLessThanOrEqual(1500)
  })
  test('insideBin moves a value next to a bin into it, by very little', () => {
    for (const scale of [0.01, 0.02, 0.32, 2.56])
      for (let k = -40; k <= 40; k++) {
        const edge = k * scale
        for (const x of [
          edge,
          edge * (1 + 1e-7),
          edge * (1 - 1e-7),
          edge + 1e-9,
          edge - 1e-9,
        ])
          for (const key of [k - 1, k]) {
            const y = insideBin(x, key, scale)
            expect(Math.floor(y / scale)).toBe(key)
            expect(Math.abs(y - x)).toBeLessThan(
              1e-6 * Math.max(1, Math.abs(x))
            )
          }
      }
  })
  test('a build binned by the GPU stays in that bin, through mergePlot', () => {
    // a total of exactly 37.3 is on the edge of two 0.02-wide bins: f32 and f64 sums can put it
    // on either side, and the plot must keep the side the GPU picked
    const scale = 0.02
    for (const x of [
      37.3, 37.299999999999997, 37.300000000000004, 0, 4, 659.74,
    ])
      for (const side of [-1, 0]) {
        const at = Math.round(x / scale) + side
        const store = new PlotStore({ scale, base: -1, len: 40000 })
        store.add(x, 5, () => ['a'], at + 1) // (bins are relative to base)
        const [build] = Object.values(store.data())
        expect(Math.floor(build!.plot! / scale)).toBe(at)
        expect(Math.abs(build!.plot! - x)).toBeLessThan(1e-9)
        const [merged] = Object.values(mergePlot([store.data()], scale))
        expect(Math.floor(merged!.plot! / scale)).toBe(at)
        expect(merged!.value).toBe(5)
      }
  })
})

describe('kernel interval bounds are sound', () => {
  const { target, er, critRate } = formula()
  const nodes = [target, er, critRate]
  const keys = ['atk_', 'atk', 'cr', 'cd', 'er', 'em', 'dmg_', ...sets]
  const col = new Map(keys.map((k, i) => [k, i]))
  const iv = kernelTesting.emitInterval(
    [nodes],
    (k) => [`L[${col.get(k)}]`, `H[${col.get(k)}]`],
    'u_'
  )
  const bounds = new Function(
    'L',
    'H',
    `${kernelTesting.RES};${iv.codes[0]};return [${iv.outs[0].map(([l, h]) => `${l},${h}`).join(',')}]`
  ) as (L: number[], H: number[]) => number[]
  const point = precompute(
    nodes,
    Object.fromEntries(keys.map((k) => [k, 0])),
    (x) => x.path[1],
    1
  )
  test('random boxes and points', () => {
    const rand = rng(42)
    const spans: Record<string, [number, number]> = {
      atk_: [0, 2.5],
      atk: [0, 1500],
      cr: [-0.2, 1.6],
      cd: [0, 3],
      er: [0, 2.5],
      em: [0, 1000],
      dmg_: [0, 0.6],
    }
    for (let t = 0; t < 2000; t++) {
      const L: number[] = [],
        H: number[] = []
      for (const k of keys) {
        const [a, b] = spans[k] ?? [0, 5] // set counts
        const x = a + rand() * (b - a),
          y = a + rand() * (b - a)
        L.push(Math.min(x, y))
        H.push(Math.max(x, y))
      }
      const out = bounds(L, H)
      for (let p = 0; p < 20; p++) {
        const values = Object.fromEntries(
          keys.map((k, i) => [k, L[i] + rand() * (H[i] - L[i])])
        )
        const v = point([{ values }])
        v.forEach((x, i) => {
          expect(x).toBeGreaterThanOrEqual(out[2 * i] - 1e-9 * Math.abs(x))
          expect(x).toBeLessThanOrEqual(out[2 * i + 1] + 1e-9 * Math.abs(x))
        })
      }
    }
  })
})

describe('solver worker lifecycle', () => {
  const problem = () => ({
    arts: makeArts(rng(42), 3, false),
    optimizationTarget: formula().target,
    constraints: [],
    exclusion: {},
    topN: 1,
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.resetModules()
  })

  test('CPU leads solve the listed work directly, GPU leads wait for a decision for the same run', async () => {
    const scope = { onmessage: (_event: { data: WorkerCommand }) => {} }
    const replies: WorkerResult[] = []
    vi.stubGlobal('self', scope)
    vi.stubGlobal('postMessage', (msg: WorkerResult) => replies.push(msg))
    await import('./BackgroundWorker.js')
    const input = problem()
    const send = (data: WorkerCommand) => scope.onmessage({ data })
    const init = (run: number, waitForCPU: boolean) =>
      send({
        command: 'init',
        lead: true,
        run,
        problem: input,
        localMax: 1e6,
        waitForCPU,
        gpuMinTotal: 1,
      })
    init(1, false)
    expect(replies.map((r) => r.resultType)).toEqual(['started', 'ready'])
    const expected = solveLocal(preprocess(input), input.exclusion)
    expect(replies[1]).toMatchObject({ lead: { local: expected } })
    replies.length = 0
    init(2, true)
    send({ command: 'discard', run: 2 })
    send({ command: 'proceed', run: 2 })
    expect(replies.map((r) => r.resultType)).toEqual(['started', 'prepared'])
    replies.length = 0
    init(3, true)
    send({ command: 'discard', run: 2 })
    send({ command: 'proceed', run: 3 })
    expect(replies.map((r) => r.resultType)).toEqual([
      'started',
      'prepared',
      'ready',
    ])
    expect(replies[2]).toMatchObject({ lead: { local: expected } })
  })

  test('discards CPU fallback work if cancelled during GPU setup', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('navigator', { gpu: {} })
    const { GPUSolver } = await import('./gpu.js')
    vi.spyOn(GPUSolver, 'create').mockResolvedValue(undefined)
    const commands: WorkerCommand[] = []
    class Lead {
      onmessage?: (e: { data: WorkerResult }) => void
      terminate = vi.fn()
      postMessage(msg: WorkerCommand) {
        commands.push(msg)
        if (msg.command === 'init' && msg.lead) {
          const setup = preprocess(msg.problem)
          this.onmessage?.({
            data: {
              resultType: 'prepared',
              run: msg.run,
              setup,
              plot: setup.plot,
              fullTotal: 1000,
            },
          })
        }
      }
    }
    vi.stubGlobal('Worker', Lead)
    const { GOSolver } = await import('./GOSolver.js')
    const solver = new GOSolver(
      problem(),
      {
        total: 0,
        tested: 0,
        skipped: 0,
        failed: 0,
        testedPerSecond: 0,
        skippedPerSecond: 0,
      },
      1,
      { gpu: true, gpuMinTotal: 1 }
    )
    const done = solver.solve()
    solver.cancel()
    await expect(done).rejects.toThrow('Solver cancelled')
    expect(commands.map((c) => c.command)).toEqual(['init', 'discard'])
    expect(commands[1].run).toBe(commands[0].run)
    vi.runOnlyPendingTimers()
  })

  test('retires a silent lead once and clears its replacement timer on a matching reply', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('navigator', { gpu: {} })
    const leads: Lead[] = []
    class Lead {
      run = -1
      waitForCPU?: boolean
      onmessage?: (e: { data: WorkerResult }) => void
      terminate = vi.fn()
      postMessage(msg: WorkerCommand) {
        this.run = msg.run
        if (msg.command === 'init' && msg.lead) this.waitForCPU = msg.waitForCPU
      }
      constructor() {
        leads.push(this)
      }
    }
    vi.stubGlobal('Worker', Lead)
    const { GOSolver } = await import('./GOSolver.js')
    const solver = new GOSolver(
      problem(),
      {
        total: 0,
        tested: 0,
        skipped: 0,
        failed: 0,
        testedPerSecond: 0,
        skippedPerSecond: 0,
      },
      1,
      { gpu: true }
    )
    const done = solver.solve()
    expect(leads[0].waitForCPU).toBe(false)
    vi.advanceTimersByTime(20_000)
    expect(leads).toHaveLength(2)
    expect(leads[0].terminate).toHaveBeenCalledOnce()
    const current = leads[1]
    const pending = vi.getTimerCount()
    current.onmessage?.({
      data: { resultType: 'started', run: current.run - 1 },
    })
    expect(vi.getTimerCount()).toBe(pending)
    current.onmessage?.({ data: { resultType: 'started', run: current.run } })
    expect(vi.getTimerCount()).toBe(pending - 1)
    vi.advanceTimersByTime(20_000)
    expect(current.terminate).not.toHaveBeenCalled()
    solver.cancel()
    await expect(done).rejects.toThrow('Solver cancelled')
    expect(current.terminate).toHaveBeenCalledOnce()
  })
})

describe('dominance with penalties and upper limits', () => {
  const arts: ArtifactsBySlot = {
    base: { atk: 0 },
    values: objKeyMap(allArtifactSlotKeys, (slot) =>
      (slot === 'flower' ? [1, 2, 3] : [0]).map((atk) => ({
        id: slot + atk,
        values: { atk },
      }))
    ),
  }
  const atk = r('atk')
  test.each([
    true,
    'minimums',
    false,
  ] as const)('keeps a lower stat that wins or is required (range pass %s)', (range) => {
    for (const [optimizationTarget, constraints, expected] of [
      [prod(-1, atk), [], -1],
      [res(atk), [], 1 / 5],
      [frac(2, atk), [], 2 / 3],
      [threshold(1, atk, 5, -2), [], 5],
      [prod(atk, sum(2, prod(-1, atk))), [], 1],
      [sum(atk, threshold(atk, 3, -10, 0)), [], 2],
      [atk, [{ value: prod(-1, atk), min: -1 }], 1],
      [prod(atk, sum(4, prod(-1, atk))), [], 4],
    ] as const) {
      const setup = preprocess(
        {
          arts,
          optimizationTarget,
          constraints: [...constraints],
          topN: 1,
          exclusion: {},
        },
        range
      )
      expect(solveLocal(setup, {}).builds[0]?.value).toBe(expected)
    }
  })

  test('agrees with exhaustive scoring across mixed stat effects', () => {
    const er = r('er')
    const probes: [OptNode, { value: OptNode; min: number }[]][] = [
      [sum(atk, threshold(er, 12, -10, 0)), []],
      [sum(prod(10, atk), er), [{ value: prod(-1, er), min: -9 }]],
      [prod(atk, sum(10, prod(-1, er))), []],
      [prod(er, sum(18, prod(-1, er))), []],
      [prod(atk, res(prod(1 / 16, er))), []],
      [frac(atk, sum(2, er)), []],
    ]
    for (let seed = 1; seed <= 20; seed++) {
      const random = rng(seed)
      const pool = {
        base: { atk: 0, er: 0 },
        values: objKeyMap(allArtifactSlotKeys, (slot) =>
          Array.from({ length: 4 }, (_, i) => ({
            id: slot + i,
            set: A,
            values: {
              atk: Math.floor(random() * 5),
              er: Math.floor(random() * 5),
            },
          }))
        ),
      }
      for (const [
        index,
        [optimizationTarget, constraints],
      ] of probes.entries()) {
        const expected = bruteForce(
          pool,
          [optimizationTarget, ...constraints.map((c) => c.value)],
          constraints.map((c) => c.min),
          {},
          1,
          false
        ).top[0]?.value
        const setup = preprocess({
          arts: pool,
          optimizationTarget,
          constraints,
          topN: 1,
          exclusion: {},
        })
        const actual = solveLocal(setup, {}).builds[0]?.value
        const label = JSON.stringify({ seed, index })
        if (expected === undefined) expect(actual, label).toBeUndefined()
        else expect(actual, label).toBeCloseTo(expected, 9)
      }
    }
  })
})
