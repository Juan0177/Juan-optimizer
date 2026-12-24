// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { useExtraBuffsOpen } from './useExtraBuffsOpen'

afterEach(cleanup)

type Props = Parameters<typeof useExtraBuffsOpen>[0]
const come = (initialProps: Props) => {
  const hook = renderHook((props: Props) => useExtraBuffsOpen(props), {
    initialProps,
  })
  let props = initialProps
  return {
    open: () => hook.result.current[0],
    set: (open: boolean) => act(() => hook.result.current[1](open)),
    change: (next: Partial<Props>) => {
      props = { ...props, ...next }
      hook.rerender(props)
    },
  }
}

describe('Extra buffs: open or closed', () => {
  it('opens on coming to the tab with buffs that count', () => {
    expect(come({ mode: 'inventory', count: 2, off: false }).open()).toBe(true)
    expect(come({ mode: 'inventory', count: 0, off: false }).open()).toBe(false)
  })

  it('stays closed on coming to the tab while they are switched off', () => {
    expect(come({ mode: 'inventory', count: 2, off: true }).open()).toBe(false)
    expect(come({ mode: 'kqm', count: 2, off: true }).open()).toBe(false)
  })

  it('follows each tab’s own switch', () => {
    const page = come({ mode: 'inventory', count: 2, off: false })
    page.change({ mode: 'kqm', count: 1, off: true })
    expect(page.open()).toBe(false)
    page.change({ mode: 'inventory', count: 2, off: false })
    expect(page.open()).toBe(true)
  })

  it('leaves it as it is when the switch is turned, either way', () => {
    const page = come({ mode: 'inventory', count: 2, off: false })
    page.change({ off: true })
    expect(page.open()).toBe(true)
    page.set(false)
    page.change({ off: false })
    expect(page.open()).toBe(false)
  })

  it('opens for a buff added while they count, not while they are off', () => {
    const page = come({ mode: 'inventory', count: 0, off: false })
    page.change({ count: 1 })
    expect(page.open()).toBe(true)
    const off = come({ mode: 'inventory', count: 1, off: true })
    off.change({ count: 2 })
    expect(off.open()).toBe(false)
  })

  it('can be opened while they are off, and stays open as they are edited', () => {
    const page = come({ mode: 'inventory', count: 1, off: true })
    page.set(true)
    page.change({ count: 2 })
    page.change({ count: 0 })
    page.change({ count: 1 })
    expect(page.open()).toBe(true)
  })

  it('a tab without buffs keeps it as it was', () => {
    const page = come({ mode: 'inventory', count: 2, off: false })
    page.change({ mode: 'kqm', count: 0 })
    expect(page.open()).toBe(true)
  })

  it('a tab switched off without buffs is closed', () => {
    const page = come({ mode: 'inventory', count: 2, off: false })
    page.change({ mode: 'kqm', count: 0, off: true })
    expect(page.open()).toBe(false)
  })
})
