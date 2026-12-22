import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import { dynRead } from '@genshin-optimizer/gi/wr'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as fast from '../fastSearch'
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
})
afterEach(() => {
  vi.restoreAllMocks()
  clearTeamOptSolveMemo()
})

it('answers with drafts only while drafting, and only for large pools', async () => {
  const { solve, drafting } = createTeamSolver(solveRaw, false)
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

it('looks carefully for Quick, and searches exactly only small pools', async () => {
  drafted(100, true, 100.5)
  const { solve, drafting } = createTeamSolver(solveRaw, true)
  await drafting(async () => expect((await solve(input()))?.value).toBe(100))
  expect((await solve(input()))?.value).toBe(100.5)
  expect(fast.fastSearch).toHaveBeenCalledTimes(2)
  // (remembered, for what it has to beat too)
  expect((await solve(input(100.5)))?.value).toBe(100.5)
  expect(await solve(input(100.6))).toBeUndefined()
  expect(fast.fastSearch).toHaveBeenCalledTimes(2)
  expect(solveRaw).not.toHaveBeenCalled()
  expect((await solve(input(undefined, 3)))?.value).toBe(101)
  expect(solveRaw).toHaveBeenCalledOnce()
})

it('does not take Quick’s answer for a proven one, but the other way around', async () => {
  const { solve } = createTeamSolver(solveRaw, true)
  expect((await solve(input()))?.value).toBe(100)
  expect((await solve(input(), false))?.value).toBe(101)
  expect((await solve(input()))?.value).toBe(101)
  expect(solveRaw).toHaveBeenCalledOnce()
})

it('never answers Quick below a draft', async () => {
  drafted(100, true, 99)
  const { solve, drafting } = createTeamSolver(solveRaw, true)
  await drafting(() => solve(input()))
  expect((await solve(input()))?.value).toBe(100)
  expect(solveRaw).not.toHaveBeenCalled()
})

it('gives the exact search the last word when no build seems to meet the requirements', async () => {
  drafted(100, false)
  const { solve } = createTeamSolver(solveRaw, true)
  // (above a build that does, there is only nothing better)
  expect(await solve(input(100))).toBeUndefined()
  expect(solveRaw).not.toHaveBeenCalled()
  expect((await solve(input()))?.value).toBe(101)
  expect(solveRaw).toHaveBeenCalledOnce()
})

it('stops drafting when the work fails', async () => {
  const { drafting, isDrafting } = createTeamSolver(solveRaw, true)
  await expect(
    drafting(async () => {
      expect(isDrafting()).toBe(true)
      throw new Error('stopped')
    })
  ).rejects.toThrow('stopped')
  expect(isDrafting()).toBe(false)
})

it('remembers a draft just below what it had to beat, for a search of what comes close', async () => {
  const { draft } = createTeamSolver(solveRaw, true)
  expect(await draft(input(100.5))).toBeUndefined()
  expect((await draft(input(100.5), 0.009))?.value).toBe(100)
  expect(await draft(input(103), 0.009)).toBeUndefined()
  expect((await draft(input(90)))?.value).toBe(100)
  expect(fast.fastSearch).toHaveBeenCalledOnce()
})

it('remembers what a draft did not reach, down to where it looked', async () => {
  const { draft } = createTeamSolver(solveRaw, true)
  drafted(50)
  expect(await draft(input(100))).toBeUndefined()
  expect(await draft(input(100), 0.009)).toBeUndefined()
  expect(await draft(input(120))).toBeUndefined()
  expect(fast.fastSearch).toHaveBeenCalledOnce()
  // (lower than it looked: again)
  expect((await draft(input(40)))?.value).toBe(50)
  expect(fast.fastSearch).toHaveBeenCalledTimes(2)
})

it('finds nothing in a draft that misses a requirement, and searches without a slope to follow', async () => {
  const { draft } = createTeamSolver(solveRaw, true)
  drafted(100, false)
  expect(await draft(input())).toBeUndefined()
  expect(solveRaw).not.toHaveBeenCalled()
  clearTeamOptSolveMemo()
  vi.mocked(fast.fastSearch).mockResolvedValue(undefined)
  expect((await draft(input()))?.value).toBe(101)
  expect(solveRaw).toHaveBeenCalledOnce()
})
