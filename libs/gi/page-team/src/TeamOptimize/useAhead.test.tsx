import { act, renderHook } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAhead } from './useAhead'

type Setup = { weapons: string[]; talents: number }
const start: Setup = { weapons: [], talents: 9 }

/** Setup kept by a page, and the changes made ahead of it */
const ahead = (onlyFlush = false) => {
  const saves: Setup[] = []
  const hook = renderHook(() => {
    const [saved, setSaved] = useState(start)
    const [shown, change, flush] = useAhead<Setup>(
      saved,
      (update) =>
        setSaved((value) => {
          const next = structuredClone(value)
          const updated = update(next) ?? next
          if (JSON.stringify(saves.at(-1)) !== JSON.stringify(updated))
            saves.push(updated)
          return updated
        }),
      structuredClone,
      onlyFlush
    )
    return { saved, shown, change, flush }
  })
  return { ...hook, saves }
}
const lock = (key: string) => (setup: Setup) => {
  setup.weapons = [...setup.weapons, key]
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('changes shown ahead of what is saved', () => {
  it('shows each at once, and saves them together once they pause', () => {
    const { result, saves } = ahead()
    act(() => result.current.change(lock('a')))
    act(() => result.current.change(lock('b')))
    expect(result.current.shown.weapons).toEqual(['a', 'b'])
    expect(result.current.saved).toBe(start)
    expect(saves).toEqual([])
    act(() => vi.advanceTimersByTime(3000))
    expect(saves).toEqual([{ weapons: ['a', 'b'], talents: 9 }])
    expect(result.current.shown).toBe(result.current.saved)
  })

  it('keeps one made while the others are being saved', () => {
    const { result } = ahead()
    act(() => result.current.change(lock('a')))
    act(() => {
      result.current.flush()
      result.current.change(lock('b'))
    })
    expect(result.current.saved.weapons).toEqual(['a'])
    expect(result.current.shown.weapons).toEqual(['a', 'b'])
    act(() => vi.advanceTimersByTime(3000))
    expect(result.current.saved.weapons).toEqual(['a', 'b'])
  })

  it('waits for the menu to close where it is told to', () => {
    const { result, saves } = ahead(true)
    act(() => result.current.change(lock('a')))
    act(() => vi.advanceTimersByTime(10_000))
    expect(saves).toEqual([])
    act(() => result.current.flush())
    expect(saves).toHaveLength(1)
  })

  it('loses nothing when the page goes', () => {
    const save = vi.fn()
    const { result, unmount } = renderHook(() =>
      useAhead<Setup>(start, save, structuredClone, true)
    )
    act(() => result.current[1](lock('a')))
    act(() => {
      window.dispatchEvent(new Event('pagehide'))
    })
    expect(save).toHaveBeenCalledTimes(1)
    act(() => result.current[1](lock('b')))
    unmount()
    expect(save).toHaveBeenCalledTimes(2)
    const last = structuredClone(start)
    save.mock.calls[1][0](last)
    expect(last.weapons).toEqual(['b'])
  })
})
