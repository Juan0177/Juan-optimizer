import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import type {
  ArtifactBuildData,
  ArtifactsBySlot,
} from '@genshin-optimizer/gi/solver'
import { dynRead } from '@genshin-optimizer/gi/wr'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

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
      GPUSolver: {
        create: async () => ({
          destroy: () => {},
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
  })
})
