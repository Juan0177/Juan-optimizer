import { expect, it } from 'vitest'
import { createEventQueue, type SimEvent } from '../../eventQueue'

const run = () => {}
/** The order in which events come out until `t` */
const taken = (
  queue: ReturnType<typeof createEventQueue>,
  t = Number.POSITIVE_INFINITY,
  inclusive = false
) => {
  const out: SimEvent[] = []
  for (;;) {
    const next = queue.takeUntil(t, inclusive)
    if (!next) return out.map(({ seq }) => seq)
    out.push(next)
  }
}

it('takes events by frame, then priority, then age', () => {
  const queue = createEventQueue()
  for (const [t, priority] of [
    [5, 1],
    [3, 2],
    [5, 0],
    [3, 2],
    [3, 1],
    [9, 0],
  ])
    queue.add(t, run, priority)
  expect(queue.nextAt()).toBe(3)
  expect(taken(queue, 3)).toEqual([])
  expect(taken(queue, 3, true)).toEqual([4, 1, 3])
  expect(taken(queue)).toEqual([2, 0, 5])
  expect(queue.nextAt()).toBe(Number.POSITIVE_INFINITY)
})

it('moves an event that is still to happen, and leaves one that has', () => {
  const queue = createEventQueue()
  const [first, second] = [1, 2].map((t) => queue.add(t, run, 0))
  queue.add(4, run, 0)
  queue.delay(second, 3)
  queue.delay(first, 3)
  // (as old as they were: before the one that was at that frame)
  expect(taken(queue)).toEqual([0, 2, 1])
  queue.delay(first, 3)
  expect(taken(queue)).toEqual([])
})

it('keeps the order of a sorted list, whatever comes in between', () => {
  const queue = createEventQueue()
  const all: SimEvent[] = []
  const out: number[] = []
  const expected: number[] = []
  for (let i = 0; i < 400; i++) {
    const t = Math.floor(i / 4) + ((i * 37) % 23)
    all.push(queue.add(t, run, (i * 7) % 3))
    if (i % 5 === 4) queue.delay(all[(i * 13) % all.length], i % 6)
    if (i % 11) continue
    const until = Math.floor(i / 4)
    out.push(...taken(queue, until))
    const due = all
      .filter((e) => e.t < until && !expected.includes(e.seq))
      .sort((a, b) => a.t - b.t || a.priority - b.priority || a.seq - b.seq)
    expected.push(...due.map((e) => e.seq))
  }
  expect(out.length).toBeGreaterThan(200)
  expect(out).toEqual(expected)
})
