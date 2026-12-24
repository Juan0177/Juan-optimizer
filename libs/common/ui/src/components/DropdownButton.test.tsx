// @vitest-environment jsdom
import { Dialog, MenuItem } from '@mui/material'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { DropdownButton } from './DropdownButton'

const focused = () => document.activeElement?.textContent
const button = () => screen.getByText('Order')
const open = () => act(async () => fireEvent.click(button()))
const key = (key: string) =>
  act(async () => {
    const target = document.activeElement!
    fireEvent.keyDown(target, { key })
    fireEvent.keyUp(target, { key })
  })
const isClosed = () =>
  waitFor(() => expect(screen.queryByRole('menu')).toBeNull())

function Order({ onChoose = () => {} }: { onChoose?: (by: string) => void }) {
  const [chosen, setChosen] = useState('Level')
  return (
    <DropdownButton title="Order">
      {['Name', 'Level', 'Rarity'].map((by) => (
        <MenuItem
          key={by}
          selected={by === chosen}
          onClick={() => {
            setChosen(by)
            onChoose(by)
          }}
        >
          {by}
        </MenuItem>
      ))}
    </DropdownButton>
  )
}

describe('DropdownButton', () => {
  it('is used by keyboard: opens at the chosen item, and ends on the button', async () => {
    const onChoose = vi.fn()
    render(<Order onChoose={onChoose} />)
    await open()
    expect(focused()).toBe('Level')
    await key('ArrowDown')
    expect(focused()).toBe('Rarity')
    await key('Enter')
    expect(onChoose.mock.calls).toEqual([['Rarity']])
    expect(document.activeElement).toBe(button())
    await isClosed()

    await open()
    await key(' ')
    expect(onChoose.mock.calls).toEqual([['Rarity'], ['Rarity']])
    expect(document.activeElement).toBe(button())
    await isClosed()

    await open()
    await key('Tab')
    expect(onChoose).toHaveBeenCalledTimes(2)
    expect(document.activeElement).toBe(button())
    await isClosed()
  })

  it('ends on the button after a click on an item too', async () => {
    const onChoose = vi.fn()
    render(<Order onChoose={onChoose} />)
    await open()
    await act(async () => fireEvent.click(screen.getByText('Name')))
    expect(onChoose.mock.calls).toEqual([['Name']])
    expect(document.activeElement).toBe(button())
    await isClosed()
  })

  it('closes with Escape, the dialog around it stays', async () => {
    const onClose = vi.fn()
    render(
      <Dialog open onClose={onClose}>
        <Order />
      </Dialog>
    )
    await open()
    expect(focused()).toBe('Level')
    await key('Escape')
    await isClosed()
    expect(document.activeElement).toBe(button())
    expect(onClose).not.toHaveBeenCalled()
    await key('Escape')
    expect(onClose).toHaveBeenCalled()
  })

  it('leaves the focus where a click beside it put it', async () => {
    render(
      <>
        <Order />
        <input aria-label="Search" />
      </>
    )
    await open()
    // (it listens from the next tick on)
    await act(() => new Promise((resolve) => setTimeout(resolve)))
    const search = screen.getByLabelText('Search')
    await act(async () => {
      search.focus()
      fireEvent.click(search)
    })
    await isClosed()
    expect(document.activeElement).toBe(search)
  })
})
