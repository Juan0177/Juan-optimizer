import { objKeyMap } from '@genshin-optimizer/common/util'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import { dynRead, max, prod, sum } from '@genshin-optimizer/gi/wr'
import { describe, expect, it, vi } from 'vitest'
import {
  type ArtifactBuildData,
  type ArtifactsBySlot,
  countBuilds,
} from '../common.js'
import { GPUSolver, testing } from './gpu.js'
import * as gpuDevice from './gpuDevice.js'
import { gpuDispatchPlan, MAX_INVOCATIONS } from './gpuDispatch.js'
import { WORKGROUP } from './gpuShader.js'
import { remainingBuilds, sweepRemaining } from './gpuSubsets.js'

const { shaderSource } = testing

describe('WebGPU dispatch slices', () => {
  it('keeps batch boundaries across slices and clips the last workgroup', () => {
    const plan = gpuDispatchPlan(WORKGROUP * 7 + 3, 7, 2 * WORKGROUP * 7 + 1)
    expect(plan.batches).toBe(4)
    const ranges: number[][] = []
    const send = (...args: number[]) => ranges.push(args)
    plan.submit(0, 1, send)
    plan.submit(1, 3, send)
    plan.submit(3, plan.batches, send)
    expect(ranges).toEqual([
      [0, 2 * WORKGROUP, 2, 1],
      [2 * WORKGROUP, 2 * WORKGROUP, 2, 1],
      [4 * WORKGROUP, 2 * WORKGROUP, 2, 1],
      [6 * WORKGROUP, WORKGROUP + 3, 2, 1],
    ])
  })

  it('covers every prefix once within invocation and grid limits on a large sweep', () => {
    const outer = 2 ** 31 - 1
    const plan = gpuDispatchPlan(outer, 1, MAX_INVOCATIONS * 2)
    let cursor = 0
    let submissions = 0
    plan.submit(0, plan.batches, (start, count, wx, wy) => {
      expect(start).toBe(cursor)
      expect(start % WORKGROUP).toBe(0)
      expect(count).toBe(Math.min(outer - cursor, MAX_INVOCATIONS))
      expect(wx).toBeLessThanOrEqual(65535)
      expect(wy).toBeLessThanOrEqual(65535)
      expect(wx * wy * WORKGROUP).toBe(MAX_INVOCATIONS)
      cursor += count
      submissions++
    })
    expect(cursor).toBe(outer)
    expect(submissions).toBe(512)
  })
})

describe('WebGPU shader', () => {
  // a team's damage sums every attack of a long rotation: Metal rejects an expression nested
  // more than 256 levels, and the search went to the CPU (seconds per search)
  it('computes a long sum or max in steps of at most 64 operands', () => {
    const attacks = Array.from({ length: 300 }, (_, i) =>
      prod(i + 1, dynRead('atk'))
    )
    const src = shaderSource(
      [sum(...attacks), max(...attacks)],
      [1],
      ['atk'],
      {
        base: {},
        values: Object.fromEntries(
          allArtifactSlotKeys.map((slot) => [slot, []])
        ) as never,
      },
      undefined,
      undefined,
      0
    )!
    const statements = src.split(';')
    const most = (re: RegExp) =>
      Math.max(...statements.map((s) => s.match(re)?.length ?? 0))
    expect(most(/\+/g)).toBeLessThanOrEqual(64)
    expect(most(/max\(/g)).toBeLessThanOrEqual(64)
  })

  // a sweep of more than 2^32 matching builds would wrap the count past 0, under the cap, and its
  // overflow (the CPU's turn) would be missed
  it('counts candidates only while under their cap, so the count never wraps', () => {
    const src = shaderSource(
      [prod(2, dynRead('atk')), dynRead('atk')],
      [1],
      ['atk'],
      {
        base: {},
        values: Object.fromEntries(
          allArtifactSlotKeys.map((slot) => [slot, []])
        ) as never,
      },
      undefined,
      undefined,
      0
    )!
    const adds = [...src.matchAll(/atomicAdd\(&CNT\[0\]/g)].map((m) => m.index!)
    expect(adds.length).toBeGreaterThan(0)
    for (const at of adds)
      expect(src.slice(Math.max(0, at - 160), at)).toContain(
        'atomicLoad(&CNT[0]) <= P.cap'
      )
  })

  // its own names (set counts c0…c4, rows w0…w4) must not hide the formula's
  it('names the steps of a long sum apart from its own variables', () => {
    const attacks = Array.from({ length: 400 }, (_, i) =>
      prod(i + 1, dynRead('atk'))
    )
    const src = shaderSource(
      [sum(...attacks), dynRead('atk')],
      [1],
      ['atk'],
      {
        base: {},
        values: Object.fromEntries(
          allArtifactSlotKeys.map((slot) => [slot, []])
        ) as never,
      },
      undefined,
      { rainbow: 0b111110, maskOffset: 0 },
      0
    )!
    const names = [...src.matchAll(/let (\w+)/g)].map((m) => m[1])
    const steps = names.filter((n) => /^ws\d+$/.test(n))
    const own = new Set(names.filter((n) => !/^ws\d+$/.test(n)))
    expect(steps.length).toBeGreaterThan(4)
    expect(new Set(steps).size).toBe(steps.length)
    expect(steps.filter((n) => own.has(n))).toEqual([])
  })

  it('selects mixed-piece mask dynamically from Params uniforms so pipelines are reusable across set rules', () => {
    const source = (rules: {
      rainbow: number
      noFour?: number
      maskOffset: number
    }) =>
      testing.shaderSource(
        [dynRead('atk')],
        [],
        ['atk'],
        {
          base: {},
          values: Object.fromEntries(
            allArtifactSlotKeys.map((slot) => [slot, []])
          ) as never,
        },
        undefined,
        rules,
        0
      )!
    const twoTwo = source({
      rainbow: 0b111111,
      noFour: 0b111100,
      maskOffset: 0,
    })
    const same = source({
      rainbow: 0b11,
      noFour: 0b11,
      maskOffset: 42,
    })
    expect(twoTwo).toContain(
      'let rbm = select(P.noFour, P.rainbow, max(max(c0, c1), max(max(c2, c3), c4)) >= 4u);'
    )
    expect(twoTwo).toContain('(((rbm >> rb)')
    expect(twoTwo).toBe(same)
  })

  it('uses direct monotone scaling for constant-factor interval products', () => {
    const src = shaderSource(
      [prod(2.5, dynRead('atk'))],
      [],
      ['atk'],
      {
        base: {},
        values: Object.fromEntries(
          allArtifactSlotKeys.map((slot) => [slot, []])
        ) as never,
      },
      undefined,
      undefined,
      0
    )!
    expect(src).not.toContain('min(min(')
    expect(src).toContain('2.5*h0')
    // only the high end is checked
    expect(src).not.toContain('2.5*l0')
  })
})

describe('incremental GPU searches', () => {
  const pieces = (counts: number[]): ArtifactsBySlot => ({
    base: {},
    values: objKeyMap(allArtifactSlotKeys, (slot) =>
      Array.from(
        { length: counts[allArtifactSlotKeys.indexOf(slot)] },
        (_, n) => ({
          id: slot + n,
          values: { atk: n, er: n === 1 ? 0 : 1 },
        })
      )
    ),
  })
  const tuples = (arts: ArtifactsBySlot) =>
    allArtifactSlotKeys.reduce<ArtifactBuildData[][]>(
      (rows, slot) =>
        rows.flatMap((r) => arts.values[slot].map((a) => [...r, a])),
      [[]]
    )
  const key = (row: ArtifactBuildData[]) => row.map((a) => a.id).join(',')
  const full = pieces([3, 2, 3, 2, 1])
  const old = new Set(allArtifactSlotKeys.map((slot) => slot + 0))

  it('covers every new tuple once including additions in several slots', () => {
    for (let mask = 0; mask < 32; mask++) {
      const arts = pieces(
        allArtifactSlotKeys.map((_, i) => 1 + ((mask >> i) & 1))
      )
      const { skipped, parts } = remainingBuilds(arts, old)
      const wanted = tuples(arts).filter((row) =>
        row.some((a) => !old.has(a.id))
      )
      expect(skipped).toBe(1)
      expect(parts.flatMap(tuples).map(key).sort()).toEqual(
        wanted.map(key).sort()
      )
    }
  })

  it('finds a better combination with multiple additions and a minimum stat', async () => {
    const progress: number[] = []
    const score = (pool: ArtifactsBySlot) =>
      tuples(pool)
        .filter((row) => row.reduce((n, a) => n + a.values['er'], 0) >= 4)
        .map((arts) => ({
          arts,
          values: [arts.reduce((n, a) => n + a.values['atk'], 0)],
        }))
        .filter((c) => c.values[0] > 0)
    const result = await sweepRemaining(
      full,
      old,
      async (part, report) => {
        report?.(0.5)
        return {
          ok: true,
          candidates: score(part),
          tested: countBuilds(part),
          failed: 0,
        }
      },
      (p) => progress.push(p)
    )
    if (!result.ok) throw Error(result.reason)
    expect(result.candidates.map((c) => key(c.arts)).sort()).toEqual(
      score(full)
        .map((c) => key(c.arts))
        .sort()
    )
    expect(Math.max(...result.candidates.map((c) => c.values[0]))).toBe(5)
    expect(result.tested).toBe(35)
    expect(result.skipped).toBe(1)
    expect(progress).toEqual([...progress].sort((a, b) => a - b))
    expect(progress.at(-1)).toBe(1)
  })

  it('skips an entire covered subset and searches a disjoint subset normally', async () => {
    const sweep = vi.fn(async (arts: ArtifactsBySlot) => ({
      ok: true as const,
      tested: countBuilds(arts),
      failed: 0,
      candidates: [],
    }))
    const all = new Set(
      Object.values(full.values)
        .flat()
        .map((a) => a.id)
    )
    expect(await sweepRemaining(full, all, sweep)).toMatchObject({
      tested: 0,
      skipped: 36,
    })
    expect(sweep).not.toHaveBeenCalled()
    expect(await sweepRemaining(full, new Set(), sweep)).toMatchObject({
      tested: 36,
    })
    expect(sweep).toHaveBeenCalledOnce()
  })

  it('retries a raised cutoff on the full pool and propagates a failed or cancelled sweep', async () => {
    const retry = vi.fn(async (arts: ArtifactsBySlot) => ({
      ok: true as const,
      tested: countBuilds(arts),
      failed: 0,
      candidates: [],
      raised: arts !== full,
    }))
    expect(await sweepRemaining(full, old, retry)).toMatchObject({
      tested: 36,
      raised: false,
    })
    expect(retry).toHaveBeenCalledTimes(2)
    const stop = vi.fn(async () => {
      throw new Error('cancelled')
    })
    await expect(sweepRemaining(full, old, stop)).rejects.toThrow('cancelled')
    expect(stop).toHaveBeenCalledOnce()
    expect(
      await sweepRemaining(full, old, async () => ({
        ok: false,
        reason: 'overflow',
      }))
    ).toEqual({ ok: false, reason: 'overflow' })
  })
})

describe('single-winner GPU candidate storage', () => {
  it('rebinds the large output and repeats the sweep on overflow, then reuses it', async () => {
    const calls: number[][] = []
    const capacities: number[] = []
    let mode = 0
    const device = {
      queue: {
        submit() {},
        writeBuffer(
          _buffer: unknown,
          _offset: number,
          data: ArrayBuffer | Uint32Array
        ) {
          if (data instanceof ArrayBuffer) {
            const words = new Uint32Array(data)
            mode = words[13]
            calls.push([mode, words[14]])
          }
        },
      },
      createBuffer({ size }: { size: number }) {
        return {
          size,
          destroy() {},
          mapAsync: async () => {},
          unmap() {},
          getMappedRange: () => {
            const bytes = new ArrayBuffer(size)
            // First submission overflows. The normal pass then reports an empty pool.
            if (mode === 3) new Uint32Array(bytes)[0] = (1 << 15) + 1
            return bytes
          },
        }
      },
      createBindGroup({
        entries,
      }: {
        entries: { resource: { buffer: { size: number } } }[]
      }) {
        capacities.push(entries[5].resource.buffer.size)
        return {}
      },
      createCommandEncoder: () => ({
        beginComputePass: () => ({
          setPipeline() {},
          setBindGroup() {},
          dispatchWorkgroups() {},
          end() {},
        }),
        copyBufferToBuffer() {},
        finish: () => ({}),
      }),
    }
    const shared = vi.spyOn(gpuDevice, 'getSharedDevice').mockResolvedValue({
      device: device as unknown as GPUDevice,
      lost: { value: false },
    })
    const pipeline = vi
      .spyOn(gpuDevice, 'getCachedPipeline')
      .mockResolvedValue({
        getBindGroupLayout: () => ({}),
      } as unknown as GPUComputePipeline)
    const optTarget = dynRead('atk')
    const arts = {
      base: { atk: 0 },
      values: objKeyMap(allArtifactSlotKeys, (slot) =>
        Array.from({ length: 9 }, (_, n) => ({
          id: slot + n,
          values: { atk: n },
        }))
      ),
    }
    let solver: GPUSolver | undefined
    try {
      solver = await GPUSolver.create(
        {
          command: 'setup',
          arts,
          optTarget,
          constraints: [{ value: optTarget, min: 10 }],
          topN: 1,
          plotBase: undefined,
        },
        undefined
      )
      expect(solver).toBeDefined()
      for (let i = 0; i < 2; i++) {
        const r = await solver!.run(
          arts,
          Number.NEGATIVE_INFINITY,
          undefined,
          true
        )
        expect(r).toMatchObject({ ok: true, candidates: [], tested: 9 ** 5 })
      }
      expect(calls).toEqual([
        [3, 1 << 15],
        [2, 1 << 20],
        [2, 1 << 20],
      ])
      expect(capacities).toEqual([256 * 1024, 8 * 1024 * 1024])
      solver!.destroy()
      await expect(
        solver!.run(arts, Number.NEGATIVE_INFINITY, undefined, true)
      ).rejects.toThrow('WebGPU solver stopped')
      solver = undefined
    } finally {
      solver?.destroy()
      shared.mockRestore()
      pipeline.mockRestore()
    }
  })
})
