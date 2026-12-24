import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useStartWhenReady } from './useStartWhenReady'

const setup = (ready: boolean, can = true) => {
  const start = vi.fn()
  const view = renderHook(
    (props: { ready: boolean; can: boolean }) =>
      useStartWhenReady({ ready: () => props.ready, can: props.can, start }),
    { initialProps: { ready, can } }
  )
  return {
    start,
    ask: () => act(() => view.result.current[1]()),
    asked: () => view.result.current[0],
    page: (ready: boolean, can = true) =>
      act(() => view.rerender({ ready, can })),
  }
}

describe('useStartWhenReady', () => {
  it('starts at once when the page is up to date', () => {
    const { start, ask, asked } = setup(true)
    ask()
    expect(start).toHaveBeenCalledTimes(1)
    expect(asked()).toBe(false)
  })

  it('waits until the page has caught up, then starts once', () => {
    const { start, ask, asked, page } = setup(false)
    ask()
    page(false)
    expect(start).not.toHaveBeenCalled()
    expect(asked()).toBe(true)
    page(true)
    page(true)
    expect(start).toHaveBeenCalledTimes(1)
    expect(asked()).toBe(false)
  })

  it('is dropped when the page can’t start it after all', () => {
    const { start, ask, page } = setup(false)
    ask()
    page(true, false)
    page(true)
    expect(start).not.toHaveBeenCalled()
  })
})
