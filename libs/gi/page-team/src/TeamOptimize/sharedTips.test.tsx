// @vitest-environment jsdom

import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSharedTips, SharedTip } from './sharedTips'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

function Marks({
  isTouch = false,
  says = 'one',
  marks = ['a', 'b'],
}: {
  isTouch?: boolean
  says?: string
  marks?: string[]
}) {
  const [tips] = useState(() => createSharedTips(isTouch))
  return (
    <>
      <SharedTip tips={tips} />
      <div {...tips.area} data-testid="area">
        {marks.map((mark) => (
          <button
            key={mark}
            type="button"
            {...tips.of(() => `${mark} says ${says}`)}
          >
            <span>{mark}</span>
          </button>
        ))}
      </div>
    </>
  )
}
const tip = () => screen.queryByRole('tooltip')?.textContent
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms))
const over = (text: string) => fireEvent.pointerOver(screen.getByText(text))

describe('one tooltip for many marks', () => {
  it('opens on the mark pointed at, goes on to the next, and closes', () => {
    render(<Marks />)
    over('a')
    expect(tip()).toBeUndefined()
    wait(120)
    expect(tip()).toBe('a says one')
    over('b')
    expect(tip()).toBe('b says one')
    fireEvent.pointerOver(screen.getByTestId('area'))
    wait(500)
    expect(tip()).toBeUndefined()
    // (soon after one: the next at once)
    over('a')
    expect(tip()).toBe('a says one')
  })

  it('says what its mark says now, and goes with it', () => {
    const { rerender } = render(<Marks />)
    over('a')
    wait(120)
    rerender(<Marks says="two" />)
    expect(tip()).toBe('a says two')
    rerender(<Marks says="two" marks={['b']} />)
    wait(500)
    expect(tip()).toBeUndefined()
  })

  it('opens for a moment on a tap where nothing hovers', () => {
    render(<Marks isTouch />)
    over('a')
    wait(200)
    expect(tip()).toBeUndefined()
    fireEvent.click(screen.getByText('a'))
    expect(tip()).toBe('a says one')
    wait(2700)
    wait(500)
    expect(tip()).toBeUndefined()
  })
})
