// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { BasicFieldDisplay } from './FieldDisplay'

afterEach(cleanup)

const shown = (value: number, unit: string, fixed?: number) =>
  render(<BasicFieldDisplay field={{ text: '', value, unit, fixed }} />)
    .container.textContent

it('a number keeps its own decimals unless its sheet asks for a number of them', () => {
  expect(shown(13.5, 's')).toBe('13.5s')
  expect(shown(0.1, 's')).toBe('0.1s')
  expect(shown(18.15, '/s')).toBe('18.15/s')
  expect(shown(110.00000000000001, '%')).toBe('110%')
  expect(shown(12, 's')).toBe('12s')
  expect(shown(3, 's', 1)).toBe('3.0s')
  expect(shown(2099.6, '', 0)).toBe('2100')
})
