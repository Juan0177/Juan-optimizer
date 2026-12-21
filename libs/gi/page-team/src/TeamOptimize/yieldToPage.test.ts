import { afterEach, describe, expect, it, vi } from 'vitest'
import { yieldToPage } from './yieldToPage'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('yieldToPage', () => {
  it('goes on at once without a page, or with the page hidden', async () => {
    await yieldToPage()
    const frame = vi.fn()
    vi.stubGlobal('document', { visibilityState: 'hidden' })
    vi.stubGlobal('requestAnimationFrame', frame)
    await yieldToPage()
    expect(frame).not.toHaveBeenCalled()
  })

  it('on a page in view, goes on after its next frame', async () => {
    const frames: (() => void)[] = []
    vi.stubGlobal('document', { visibilityState: 'visible' })
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => frames.push(cb))
    let resolved = false
    const waiting = yieldToPage().then(() => {
      resolved = true
    })
    await new Promise((r) => setTimeout(r, 10))
    expect(resolved).toBe(false)
    frames.shift()?.()
    await waiting
    expect(resolved).toBe(true)
  })

  it('never waits on a frame that doesn’t come (the page hidden meanwhile)', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('document', { visibilityState: 'visible' })
    vi.stubGlobal('requestAnimationFrame', () => 0)
    let resolved = false
    const waiting = yieldToPage().then(() => {
      resolved = true
    })
    await vi.advanceTimersByTimeAsync(100)
    await waiting
    expect(resolved).toBe(true)
  })
})
