import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLive, useLive, useWhenCalm } from './livePick'

describe('createLive', () => {
  it('tells its readers of a new value, not of the same one', () => {
    const live = createLive(1)
    const listener = vi.fn()
    const stop = live.subscribe(listener)
    live.set(1)
    expect(listener).not.toHaveBeenCalled()
    live.set(2)
    expect(listener).toHaveBeenCalledTimes(1)
    stop()
    live.set(3)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('is read by a component', () => {
    const live = createLive('a')
    const { result } = renderHook(() => useLive(live))
    act(() => live.set('b'))
    expect(result.current).toBe('b')
  })
})

describe('useWhenCalm', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('applies only the last of a row of picks, once they stop', () => {
    const apply = vi.fn()
    const { result } = renderHook(() => useWhenCalm(apply))
    for (const pick of [1, 2, 3]) {
      result.current.settle(pick)
      act(() => void vi.advanceTimersByTime(200))
    }
    expect(apply).not.toHaveBeenCalled()
    act(() => void vi.advanceTimersByTime(1500))
    expect(apply.mock.calls).toEqual([[3]])
  })

  it('drops a pick taken back, or whose page is gone', () => {
    const apply = vi.fn()
    const { result, unmount } = renderHook(() => useWhenCalm(apply))
    result.current.settle(1)
    result.current.cancel()
    act(() => void vi.advanceTimersByTime(1500))
    result.current.settle(2)
    unmount()
    act(() => void vi.advanceTimersByTime(1500))
    expect(apply).not.toHaveBeenCalled()
  })
})
