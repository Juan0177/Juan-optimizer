// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import {
  forgetSearches,
  useRemembered,
  useSearchMemory,
} from './rotationSearchMemory'

type Search = { result: string; scorer: (n: number) => number }

const useSearch = (key: string) => {
  const memory = useSearchMemory<Search>(key)
  const [result, setResult] = useRemembered(memory, 'result')
  const [scorer, setScorer] = useRemembered(memory, 'scorer')
  return { memory, result, setResult, scorer, setScorer }
}

afterEach(forgetSearches)

describe("a tab's search kept when its dialog closes", () => {
  it('opens again on what it last showed, per tab and team', () => {
    const first = renderHook(() => useSearch('team:a'))
    act(() => first.result.current.setResult('found 3'))
    first.unmount()
    expect(renderHook(() => useSearch('team:a')).result.current.result).toBe(
      'found 3'
    )
    expect(
      renderHook(() => useSearch('kqm:a')).result.current.result
    ).toBeUndefined()
  })

  it('a search finishing after the dialog closed is there when it opens, and shows live', () => {
    const first = renderHook(() => useSearch('team:a'))
    const { setResult } = first.result.current
    first.unmount()
    // (the search, stopped by the close, writes its last results after it)
    act(() => setResult('stopped with 2'))
    const second = renderHook(() => useSearch('team:a'))
    expect(second.result.current.result).toBe('stopped with 2')
    act(() => setResult((r) => `${r}, done`))
    expect(second.result.current.result).toBe('stopped with 2, done')
  })

  it('keeps a function as a value (not as an update)', () => {
    const { result } = renderHook(() => useSearch('team:a'))
    const double = (n: number) => n * 2
    act(() => result.current.setScorer(() => double))
    expect(result.current.scorer?.(4)).toBe(8)
  })
})
