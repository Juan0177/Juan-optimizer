// @vitest-environment jsdom

import { act, renderHook } from '@testing-library/react'
import { useCallback } from 'react'
import { expect, it } from 'vitest'
import { useFollowed } from './useFollowed'
import { useStateOf } from './useStateOf'

const createStore = () => {
  const values: Record<string, number> = { a: 1, b: 10 }
  const listeners = new Set<() => void>()
  const followed: string[] = []
  return {
    values,
    listeners,
    set: (key: string, value: number) => {
      values[key] = value
      for (const listener of listeners) listener()
    },
    followed,
    follow: (key: string, listener: () => void) => {
      followed.push(key)
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

it('follows what is read, also when that becomes something else', () => {
  const store = createStore()
  let draws = 0
  const { result, rerender, unmount } = renderHook(
    ({ id }) => {
      draws++
      const follow = useCallback(
        (listener: () => void) => store.follow(id, listener),
        [id]
      )
      return useFollowed(follow, () => store.values[id])
    },
    { initialProps: { id: 'a' } }
  )
  expect(result.current).toBe(1)
  act(() => store.set('a', 2))
  expect(result.current).toBe(2)
  const before = draws
  act(() => store.set('b', 11))
  expect(draws).toBe(before)
  rerender({ id: 'b' })
  expect(result.current).toBe(11)
  act(() => store.set('b', 12))
  expect(result.current).toBe(12)
  rerender({ id: 'a' })
  expect(result.current).toBe(2)
  expect(store.followed).toEqual(['a', 'b', 'a'])
  unmount()
  expect(store.listeners.size).toBe(0)
})

it('takes what was saved between the draw and following it', () => {
  const store = createStore()
  const { result } = renderHook(() =>
    useFollowed(
      useCallback((listener) => {
        store.values.a = 5
        return store.follow('a', listener)
      }, []),
      () => store.values.a
    )
  )
  act(() => store.set('b', 0))
  expect(result.current).toBe(5)
})

it('keeps state with what it is of', () => {
  const [one, other] = [{}, {}]
  const { result, rerender } = renderHook(
    ({ subject }) => useStateOf<string | undefined>(subject, 'initial'),
    { initialProps: { subject: one } }
  )
  act(() => result.current[1]('picked'))
  expect(result.current[0]).toBe('picked')
  rerender({ subject: other })
  expect(result.current[0]).toBe('initial')
  act(() => result.current[1](undefined))
  expect(result.current[0]).toBeUndefined()
  rerender({ subject: one })
  expect(result.current[0]).toBe('initial')
})
