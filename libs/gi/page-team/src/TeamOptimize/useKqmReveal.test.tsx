/** When a KQM page brings its results into view, and when it stays where it is */
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useKqmReveal } from './useKqmReveal'
import type { KqmRunState } from './useKqmRun'

const idle: KqmRunState = { type: 'idle' }
const done = (startTime?: number) =>
  ({ type: 'done', startTime }) as unknown as KqmRunState
const running = (startTime: number, hasEarly = false) =>
  ({
    type: 'running',
    startTime,
    ...(hasEarly && { early: done(startTime) }),
  }) as unknown as KqmRunState

function page(first: KqmRunState) {
  const onReveal = vi.fn()
  const { result, rerender } = renderHook(
    ({ state }) => useKqmReveal(state, onReveal),
    { initialProps: { state: first } }
  )
  return {
    ask: (isNext?: boolean) => act(() => result.current(isNext)),
    /** How often the results came into view with these states, one after another */
    count: (...states: KqmRunState[]) => {
      onReveal.mockClear()
      for (const state of states) rerender({ state })
      return onReveal.mock.calls.length
    },
    onReveal,
  }
}
afterEach(cleanup)

describe('useKqmReveal', () => {
  it('opens on the results there are, or those of the run that goes on', () => {
    expect(page(done(1)).onReveal).toHaveBeenCalledTimes(1)
    expect(page(done()).onReveal).toHaveBeenCalledTimes(1)
    expect(page(idle).onReveal).not.toHaveBeenCalled()
    const opened = page(running(1))
    expect(opened.onReveal).not.toHaveBeenCalled()
    expect(opened.count(running(1, true), done(1))).toBe(1)
  })

  it('shows a run started on the page once: its early builds, not its result again', () => {
    const { ask, count } = page(done(1))
    ask()
    expect(count(running(2), running(2, true), done(2))).toBe(1)
    ask()
    expect(count(running(3), done(3))).toBe(1)
  })

  it('a rotation used with quick builds: once, not again as the run goes on from them', () => {
    const { ask, count } = page(done(1))
    expect(count(done(2), running(2, true), done(2))).toBe(0)
    ask()
    expect(count(done(3), running(3, true), done(3))).toBe(1)
    ask()
    // (its builds and the run that goes on may be seen as one)
    expect(count(running(4, true), done(4))).toBe(1)
  })

  it('stays where it is for a run from elsewhere', () => {
    const { ask, count } = page(idle)
    expect(count(running(2), running(2, true), done(2))).toBe(0)
    // (a found rotation's builds, made its own at once)
    expect(count(done(3))).toBe(0)
    // (and the ones before, put back)
    expect(count(done(2))).toBe(0)
    ask()
    expect(count(running(4), done(4))).toBe(1)
  })

  it('a run started here that ends without a result does not show the next one from elsewhere', () => {
    const { ask, count } = page(done(1))
    ask()
    // (cancelled: the last result again)
    expect(count(running(2), done(1))).toBe(0)
    expect(count(done(3))).toBe(0)
    ask()
    expect(
      count(running(4), { type: 'error', failure: {} } as never, done(5))
    ).toBe(0)
    ask()
    ask(false)
    expect(count(done(6))).toBe(0)
  })
})
