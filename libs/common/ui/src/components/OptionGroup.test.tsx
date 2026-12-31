import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { GeneralAutocomplete } from './GeneralAutocomplete'
import { OptionGroup } from './OptionGroup'

it('lists a search’s options under their headings, and picks one', () => {
  const onChange = vi.fn()
  render(
    <GeneralAutocomplete
      label="Fruit"
      options={[
        { key: 'apple', label: 'Apple', grouper: 'tree' },
        { key: 'pear', label: 'Pear', grouper: 'tree' },
        { key: 'melon', label: 'Melon', grouper: 'field' },
      ]}
      valueKey={null}
      onChange={onChange}
      toImg={() => undefined}
      groupBy={({ grouper }) => `${grouper}`}
      renderGroup={({ key, group, children }) => (
        <OptionGroup key={key} title={`From the ${group}`}>
          {children}
        </OptionGroup>
      )}
    />
  )
  const search = screen.getByRole('combobox', { name: 'Fruit' })
  act(() => search.focus())
  fireEvent.mouseDown(search)
  const listed = () =>
    [...screen.getByRole('listbox').children].map((group) => [
      group.firstElementChild?.textContent,
      within(group as HTMLElement)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ])
  expect(listed()).toEqual([
    ['From the tree', ['Apple', 'Pear']],
    ['From the field', ['Melon']],
  ])
  expect(screen.getAllByRole('group')).toEqual([
    screen.getByRole('group', { name: 'From the tree' }),
    screen.getByRole('group', { name: 'From the field' }),
  ])
  // (a heading without a match goes)
  fireEvent.change(search, { target: { value: 'mel' } })
  expect(listed()).toEqual([['From the field', ['Melon']]])
  fireEvent.click(screen.getByRole('option', { name: 'Melon' }))
  expect(onChange).toHaveBeenCalledWith('melon')
})
