import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TopPick, topChoices, topRows } from './topRows'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_: string, o: string | { defaultValue: string; n: number }) =>
      typeof o === 'string' ? o : o.defaultValue.replace('{{n}}', String(o.n)),
  }),
}))

const options = Array.from({ length: 30 }, (_, i) => ({ id: `${i}` }))
const ids = (...args: Parameters<typeof topRows>) =>
  topRows(...args).map((o) => o.id)

describe('topRows', () => {
  it('has the best so many, or all', () => {
    expect(ids(options, 10, '0')).toEqual(ids(options.slice(0, 10), 'all', '0'))
    expect(ids(options, 'all', '0')).toHaveLength(30)
    expect(ids(options, 50, '0')).toHaveLength(30)
  })

  it('has the 100% too, after them', () => {
    expect(ids(options, 10, '9')).toHaveLength(10)
    expect(ids(options, 10, '17')).toHaveLength(11)
    expect(ids(options, 10, '17').at(-1)).toBe('17')
  })
})

describe('TopPick', () => {
  it('offers what is fewer than all, and nothing for a short list', () => {
    expect(topChoices(10)).toEqual([])
    expect(topChoices(20)).toEqual([10, 15, 'all'])
    expect(topChoices(67)).toEqual([10, 15, 20, 25, 30, 40, 50, 'all'])
    const { container } = render(
      <TopPick count={6} value={20} onChange={() => {}} />
    )
    expect(container.childElementCount).toBe(0)
  })

  it('shows what is picked, all where there are not so many, and says a pick', () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <TopPick count={27} value={20} onChange={onChange} />
    )
    const field = () => screen.getByRole('combobox', { name: /Show/ })
    expect(field().textContent).toBe('Top 20')
    rerender(<TopPick count={14} value={20} onChange={onChange} />)
    expect(field().textContent).toBe('All (14)')
    for (const [name, value] of [
      ['Top 10', 10],
      ['All (27)', 'all'],
    ] as const) {
      rerender(<TopPick count={27} value={20} onChange={onChange} />)
      fireEvent.mouseDown(field())
      fireEvent.click(
        within(screen.getByRole('listbox')).getByRole('option', { name })
      )
      expect(onChange).toHaveBeenLastCalledWith(value)
    }
  })
})
