import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import { dynRead } from '@genshin-optimizer/gi/wr'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as fast from '../fastSearch'
import * as prefilter from '../prefilter'
import * as proof from '../proof'
import { clearTeamOptSolveMemo } from '../solveMemo'
import type { TeamOptSolveInput } from '../solveTypes'
import { createTeamSolver } from '../teamSolver'

const pool = (perSlot: number) =>
  allArtifactSlotKeys.flatMap((slotKey) =>
    Array.from(
      { length: perSlot },
      (_, i) =>
        ({
          id: `${slotKey}${i}`,
          slotKey,
          setKey: 'GladiatorsFinale',
          rarity: 5,
          level: 20,
          mainStatKey: 'hp',
          substats: [],
        }) as unknown as ICachedArtifact
    )
  )
const objective = dynRead('atk')
/** Pieces a slot of a pool too large to sweep (without a GPU) */
const MANY = 41
const ids = allArtifactSlotKeys.map((slot) => `${slot}0`)
const input = (above?: number, perSlot = 12): TeamOptSolveInput => ({
  characterKey: 'Amber',
  arts: pool(perSlot),
  objective,
  constraints: above === undefined ? [] : [{ value: objective, min: above }],
  exclusion: {},
  mainStatAssumptionLevel: 0,
})
const exactBest = { value: 101, artifactIds: ids }
const solveRaw = vi.fn(async ({ constraints }: TeamOptSolveInput) =>
  constraints.every(({ min }) => exactBest.value >= min) ? exactBest : undefined
)
/** What the proof says: a build is the best, none is (`null`), or nothing */
const proving = (value: number | null | undefined) =>
  vi.spyOn(proof, 'provenBest').mockImplementation(async ({ arts }) =>
    value === undefined
      ? undefined
      : {
          best:
            value === null
              ? undefined
              : {
                  arts: arts.filter((a) => ids.includes(a.id)),
                  value,
                  feasible: true,
                },
        }
  )
/** What the fast search finds: a draft, and when it looks carefully */
const drafted = (value: number, feasible = true, careful = value) =>
  vi
    .spyOn(fast, 'fastSearch')
    .mockImplementation(async ({ arts }, _above, carefully) => ({
      arts: arts.filter((a) => ids.includes(a.id)),
      value: carefully ? careful : value,
      feasible,
      others: [],
    }))

beforeEach(() => {
  vi.clearAllMocks()
  clearTeamOptSolveMemo()
  drafted(100)
  proving(undefined)
})
afterEach(() => {
  vi.restoreAllMocks()
  clearTeamOptSolveMemo()
})

it('answers with what is proven', async () => {
  proving(100.7)
  const { solve, drafting } = createTeamSolver(solveRaw)
  // (not while drafting)
  await drafting(async () => expect((await solve(input()))?.value).toBe(100))
  expect(await solve(input())).toEqual({ value: 100.7, artifactIds: ids })
  // (remembered, for drafts too, and for what it has to beat)
  expect((await solve(input(100.7)))?.value).toBe(100.7)
  expect(await solve(input(100.8))).toBeUndefined()
  await drafting(async () => expect((await solve(input()))?.value).toBe(100.7))
  expect(proof.provenBest).toHaveBeenCalledOnce()
  // (a small pool's best is proven as well)
  expect((await solve(input(undefined, 3)))?.value).toBe(100.7)
  expect(solveRaw).not.toHaveBeenCalled()
})

it('takes the word of a proof that no build is good enough, down to where it looked', async () => {
  proving(null)
  const { solve } = createTeamSolver(solveRaw)
  expect(await solve(input(120))).toBeUndefined()
  expect(await solve(input(130))).toBeUndefined()
  expect(proof.provenBest).toHaveBeenCalledOnce()
  proving(110)
  expect((await solve(input(105)))?.value).toBe(110)
  expect(solveRaw).not.toHaveBeenCalled()
})

it('sweeps above the best build known when nothing is proven', async () => {
  const { solve } = createTeamSolver(solveRaw)
  const above = () =>
    vi
      .mocked(solveRaw)
      .mock.lastCall![0].constraints.map(({ min }) => min)
      .at(0)
  expect((await solve(input()))?.value).toBe(101)
  expect(above()).toBeCloseTo(100, 6)
  // (nothing above it: it is the best)
  clearTeamOptSolveMemo()
  drafted(102)
  expect(await solve(input())).toEqual({ value: 102, artifactIds: ids })
  expect(above()).toBeCloseTo(102, 6)
  clearTeamOptSolveMemo()
  drafted(100, false)
  expect((await solve(input(90)))?.value).toBe(101)
  expect(above()).toBe(90)
  expect(solveRaw).toHaveBeenCalledTimes(3)
})

it('answers with drafts only while drafting, and only for large pools', async () => {
  const { solve, drafting } = createTeamSolver(solveRaw)
  await drafting(async () => {
    expect((await solve(input()))?.value).toBe(100)
    expect(solveRaw).not.toHaveBeenCalled()
    expect((await solve(input(undefined, 3)))?.value).toBe(101)
    expect(solveRaw).toHaveBeenCalledOnce()
  })
  // (the draft is no proof: the exact search still looks)
  expect((await solve(input()))?.value).toBe(101)
  expect(solveRaw).toHaveBeenCalledTimes(2)
  // (its answer is one for drafts too)
  await drafting(async () => expect((await solve(input()))?.value).toBe(101))
  expect(solveRaw).toHaveBeenCalledTimes(2)
})

it('looks carefully where the proof gives up on too many builds to sweep', async () => {
  drafted(100, true, 100.5)
  const { solve, drafting } = createTeamSolver(solveRaw)
  await drafting(async () =>
    expect((await solve(input(undefined, MANY)))?.value).toBe(100)
  )
  expect((await solve(input(undefined, MANY)))?.value).toBe(100.5)
  // (the proof starts from the draft)
  expect(fast.fastSearch).toHaveBeenCalledTimes(2)
  expect(vi.mocked(proof.provenBest).mock.lastCall![2]).toEqual({
    arts: ids.map((id) => expect.objectContaining({ id })),
    value: 100,
    feasible: true,
  })
  // (remembered, for what it has to beat too)
  expect((await solve(input(100.5, MANY)))?.value).toBe(100.5)
  expect(await solve(input(100.6, MANY))).toBeUndefined()
  expect(fast.fastSearch).toHaveBeenCalledTimes(2)
  expect(solveRaw).not.toHaveBeenCalled()
  expect((await solve(input()))?.value).toBe(101)
  expect(solveRaw).toHaveBeenCalledOnce()
})

it('never answers below a draft', async () => {
  drafted(100, true, 99)
  const { solve, drafting } = createTeamSolver(solveRaw)
  await drafting(() => solve(input(undefined, MANY)))
  expect((await solve(input(undefined, MANY)))?.value).toBe(100)
  expect(solveRaw).not.toHaveBeenCalled()
})

it('gives the sweep the last word when no build seems to meet the requirements', async () => {
  drafted(100, false)
  const { solve } = createTeamSolver(solveRaw)
  // (above a build that does, there is only nothing better)
  expect(await solve(input(100, MANY))).toBeUndefined()
  expect(solveRaw).not.toHaveBeenCalled()
  expect((await solve(input(undefined, MANY)))?.value).toBe(101)
  expect(solveRaw).toHaveBeenCalledOnce()
})

it('takes only the likely pieces for several builds when there are too many to sweep', async () => {
  const likely = vi
    .spyOn(prefilter, 'likelyPool')
    .mockImplementation(async ({ arts }) => arts.slice(0, 10))
  const { solve } = createTeamSolver(solveRaw)
  await solve({ ...input(), topN: 3 })
  expect(likely).not.toHaveBeenCalled()
  await solve({ ...input(undefined, MANY), topN: 3 })
  expect(
    vi.mocked(solveRaw).mock.calls.map(([{ arts }]) => arts.length)
  ).toEqual([60, 10])
})

it('stops drafting when the work fails', async () => {
  const { drafting, isDrafting } = createTeamSolver(solveRaw)
  await expect(
    drafting(async () => {
      expect(isDrafting()).toBe(true)
      throw new Error('stopped')
    })
  ).rejects.toThrow('stopped')
  expect(isDrafting()).toBe(false)
})

it('remembers a draft just below what it had to beat', async () => {
  const { solve, drafting } = createTeamSolver(solveRaw)
  await drafting(async () => {
    expect(await solve(input(100.5))).toBeUndefined()
    expect((await solve(input(90)))?.value).toBe(100)
  })
  expect(fast.fastSearch).toHaveBeenCalledOnce()
})

it('remembers what a draft did not reach, down to where it looked', async () => {
  const { solve, drafting } = createTeamSolver(solveRaw)
  drafted(50)
  await drafting(async () => {
    expect(await solve(input(100))).toBeUndefined()
    expect(await solve(input(99.1))).toBeUndefined()
    expect(await solve(input(120))).toBeUndefined()
    expect(fast.fastSearch).toHaveBeenCalledOnce()
    // (lower than it looked: again)
    expect((await solve(input(40)))?.value).toBe(50)
    expect(fast.fastSearch).toHaveBeenCalledTimes(2)
  })
})

it('finds nothing in a draft that misses a requirement, and searches without a slope to follow', async () => {
  const { solve, drafting } = createTeamSolver(solveRaw)
  drafted(100, false)
  await drafting(async () => {
    expect(await solve(input())).toBeUndefined()
    expect(solveRaw).not.toHaveBeenCalled()
    clearTeamOptSolveMemo()
    vi.mocked(fast.fastSearch).mockResolvedValue(undefined)
    expect((await solve(input()))?.value).toBe(101)
    expect(solveRaw).toHaveBeenCalledOnce()
  })
})
