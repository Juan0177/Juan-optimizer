// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  followAppBusy,
  holdDatabases,
  isAppBusy,
  useAppBusy,
  useBusySignal,
} from './useAppBusy'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

it('is busy while something holds the databases, which the header does not show', () => {
  const header = renderHook(useAppBusy).result
  const told = vi.fn()
  const stop = followAppBusy(() => told(isAppBusy()))
  const [first, second] = [holdDatabases(), holdDatabases()]
  act(() => vi.advanceTimersByTime(1000))
  expect(header.current).toEqual({ visible: false, running: false })
  expect(isAppBusy()).toBe(true)
  first()
  // (once is enough)
  first()
  expect(isAppBusy()).toBe(true)
  second()
  expect(isAppBusy()).toBe(false)
  expect(told).toHaveBeenLastCalledWith(false)
  stop()
})

it('shows a run in the header', () => {
  const header = renderHook(useAppBusy).result
  const run = renderHook(() => useBusySignal())
  act(() => vi.advanceTimersByTime(1000))
  expect(header.current).toEqual({ visible: true, running: true })
  run.unmount()
  act(() => vi.advanceTimersByTime(2000))
  expect(header.current).toEqual({ visible: false, running: false })
  expect(isAppBusy()).toBe(false)
})
