import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useResultSession } from './resultSession'

describe("a result's session getter", () => {
  const builds = { Bennett: {} }
  const weapons = { Bennett: 'weapon_1' }
  const run = (extra: object) =>
    ({ type: 'done', result: { builds, weapons, ...extra } }) as never
  const sessionOf = vi.fn(() => Promise.resolve(undefined))

  it('stays the same function while rankings stream into the same builds', () => {
    const { result, rerender } = renderHook(
      ({ state }) => useResultSession(state, sessionOf),
      { initialProps: { state: run({}) } }
    )
    const first = result.current
    rerender({ state: run({ options: { Bennett: {} } }) })
    rerender({ state: run({ rankingsComplete: true }) })
    expect(result.current).toBe(first)
    // (and reads the latest state)
    void result.current()
    expect(sessionOf).toHaveBeenLastCalledWith(
      expect.objectContaining({
        result: expect.objectContaining({ rankingsComplete: true }),
      })
    )
  })

  it('is a new one for other builds', () => {
    const { result, rerender } = renderHook(
      ({ state }) => useResultSession(state, sessionOf),
      { initialProps: { state: run({}) } }
    )
    const first = result.current
    rerender({
      state: {
        type: 'done',
        result: { builds: { Bennett: {} }, weapons },
      } as never,
    })
    expect(result.current).not.toBe(first)
  })
})
