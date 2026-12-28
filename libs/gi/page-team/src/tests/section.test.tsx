// @vitest-environment jsdom

import { section } from '@genshin-optimizer/common/react-util'
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

it('draws a part again only for what it shows, with handlers of the latest draw', () => {
  let draws = 0
  const Part = section(function Part({
    label,
    onPick,
    format,
  }: {
    label: string
    onPick?: () => void
    format?: (label: string) => string
  }) {
    draws++
    return (
      <button type="button" onClick={onPick}>
        {format?.(label) ?? label}
      </button>
    )
  })
  const [first, second] = [vi.fn(), vi.fn()]
  const { rerender } = render(<Part label="a" onPick={() => first()} />)
  rerender(<Part label="a" onPick={() => second()} />)
  expect(draws).toBe(1)
  fireEvent.click(screen.getByRole('button'))
  expect(first).not.toHaveBeenCalled()
  expect(second).toHaveBeenCalledOnce()

  rerender(<Part label="b" onPick={() => second()} />)
  expect(draws).toBe(2)
  // (not a handler: another function shows something else)
  rerender(<Part label="b" onPick={() => second()} format={(s) => `${s}!`} />)
  expect(draws).toBe(3)
  expect(screen.getByRole('button').textContent).toBe('b!')

  rerender(<Part label="b" />)
  fireEvent.click(screen.getByRole('button'))
  expect(second).toHaveBeenCalledOnce()
})
