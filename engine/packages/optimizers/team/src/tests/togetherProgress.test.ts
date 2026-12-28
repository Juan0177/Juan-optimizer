/** How far the search for everyone's gear together says it is */
import { expect, it } from 'vitest'
import { createTogetherProgress, type TogetherStep } from '../togetherProgress'

/** Where each step starts and ends, after the first setup and everyone's first options */
function follow(members: number, later: TogetherStep[]) {
  const progress = createTogetherProgress(members)
  const starts: number[] = []
  const next = (...step: Parameters<typeof progress.next>) => {
    progress.next(...step)
    starts.push(progress.now().progress)
  }
  next('setup', 0)
  for (let m = 0; m < members; m++) next('options', m)
  for (const step of later) next(step)
  const { covers, progress: at } = progress.now()
  return { starts, end: at + covers }
}

it('gives everyone’s first options the same part of it, however many they are', () => {
  const ends = [1, 2, 3, 4].map((members) => follow(members, []).end)
  for (const end of ends) expect(end).toBeCloseTo(ends[0], 9)
  // (the first member's come with the team's first formulas: as long as all the others')
  const [, lead, second, third, fourth] = follow(4, []).starts
  expect(second - lead).toBeGreaterThan(0.95 * (ends[3] - second))
  expect(fourth - third).toBeCloseTo(third - second, 9)
})

it('always leaves something for the steps to come', () => {
  const look = Array<TogetherStep>(4).fill('options')
  const more = [
    ...look,
    ...Array<TogetherStep>(12).fill('combination'),
    ...Array<TogetherStep>(8).fill('replay'),
    'setup' as const,
  ]
  const { end, starts } = follow(4, Array(5).fill(more).flat())
  for (const [i, start] of starts.entries())
    if (i) expect(start).toBeGreaterThan(starts[i - 1])
  expect(end).toBeGreaterThan(starts.at(-1)!)
  expect(end).toBeLessThan(1)
})

it('moves on within a step, and starts the next where it would have ended', () => {
  const progress = createTogetherProgress(4)
  progress.next('setup', 0)
  progress.next('options', 0)
  const { covers, progress: start } = progress.now()
  for (const part of [0, 0.25, 0.5]) progress.go(part)
  const now = progress.now()
  expect(now.progress).toBeCloseTo(start + covers * 0.625, 9)
  expect(now.covers).toBeCloseTo(covers * 0.375, 9)
  progress.next('options', 1)
  expect(progress.now().progress).toBeCloseTo(start + covers, 9)
})
