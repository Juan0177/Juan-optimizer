// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SearchField } from './SearchField'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('SearchField', () => {
  it.each([
    ['a mouse', ['(hover: hover)', '(pointer: fine)'], true],
    ['a phone', ['(pointer: coarse)'], false],
    [
      'a phone that says it can hover',
      ['(hover: hover)', '(pointer: coarse)'],
      false,
    ],
  ])('takes the focus by itself with %s: %s', (_, has, takes) => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: has.includes(query),
    }))
    render(<SearchField value="" onChange={vi.fn()} label="Search" autoFocus />)
    expect(document.activeElement === screen.getByRole('textbox')).toBe(takes)
  })
})
