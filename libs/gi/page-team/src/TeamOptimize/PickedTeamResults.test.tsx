import { act, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  PickedTeamResults,
  type TeamPicked,
  type TeamPicking,
} from './PickedTeamResults'

vi.mock('./TeamOptResults', () => ({
  TeamOptResults: ({
    result,
    picked,
    inspector,
  }: {
    result: { total: number }
    picked: boolean
    inspector: unknown
  }) => (
    <div>
      <output>{`${result.total}${picked ? ' picked' : ''}`}</output>
      {inspector as never}
    </div>
  ),
}))

const run = { total: 100, builds: {}, weapons: {} }
const viewOf = (total: number) => ({ total }) as unknown as TeamPicked['view']
const picksOf = (weaponId: string) =>
  ({ Ayaka: { weaponId } }) as unknown as TeamPicked['picks']

function setup() {
  let picking!: TeamPicking
  const onPage = vi.fn()
  const element = (page: TeamPicked) => (
    <PickedTeamResults
      {...({
        page,
        onPage,
        run,
        result: page.view ? { ...run, ...page.view } : run,
        runTeamOpt: { attacks: {} },
        inspector: (now: TeamPicking) => {
          picking = now
          return null
        },
        supplement: () => null,
      } as unknown as ComponentProps<typeof PickedTeamResults>)}
    />
  )
  const { rerender } = render(element({ picks: {} }))
  return {
    onPage,
    picking: () => picking,
    show: (page: TeamPicked) => act(() => rerender(element(page))),
    pick: (weaponId: string, total: number) => {
      act(() => picking.onPicks(picksOf(weaponId)))
      act(() => picking.onView(viewOf(total), true))
    },
    shown: () => screen.getByRole('status').textContent,
  }
}

describe('PickedTeamResults', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('shows a pick at once and tells the page once, of the last one, after they stop', () => {
    const { onPage, pick, shown } = setup()
    expect(shown()).toBe('100')
    pick('a', 90)
    expect(shown()).toBe('90 picked')
    act(() => void vi.advanceTimersByTime(200))
    pick('b', 95)
    expect(shown()).toBe('95 picked')
    act(() => void vi.advanceTimersByTime(200))
    expect(onPage).not.toHaveBeenCalled()
    act(() => void vi.advanceTimersByTime(3000))
    expect(onPage).toHaveBeenCalledTimes(1)
    expect(onPage).toHaveBeenCalledWith({
      picks: picksOf('b'),
      view: viewOf(95),
    })
  })

  it('keeps a click made while the page takes over the pick before it', () => {
    const { onPage, pick, show, shown } = setup()
    pick('a', 90)
    act(() => void vi.advanceTimersByTime(3000))
    const taken = onPage.mock.calls[0][0] as TeamPicked
    pick('b', 95)
    show(taken)
    expect(shown()).toBe('95 picked')
  })

  it('names the run’s own figure as such when a pick can’t be worked out', () => {
    const { onPage, picking, pick, shown } = setup()
    pick('a', 90)
    act(() => picking().onPicks(picksOf('b')))
    expect(shown()).toBe('90 picked')
    act(() => picking().onView(undefined, true))
    expect(shown()).toBe('100')
    act(() => void vi.advanceTimersByTime(3000))
    expect(onPage).toHaveBeenLastCalledWith({
      picks: picksOf('b'),
      isRunShown: true,
    })
    pick('c', 95)
    expect(shown()).toBe('95 picked')
  })

  it('follows the page when it sets the picks itself, and drops the ones waiting', () => {
    const { onPage, picking, pick, show, shown } = setup()
    pick('a', 90)
    act(() => picking().total.set(90))
    show({ picks: {} })
    expect(shown()).toBe('100')
    expect(picking().total.get()).toBeUndefined()
    act(() => void vi.advanceTimersByTime(3000))
    expect(onPage).not.toHaveBeenCalled()
  })
})
