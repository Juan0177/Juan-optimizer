// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { showUndoToast, UndoToastHost } from './UndoToast'

describe('UndoToastHost', () => {
  const press = (init?: KeyboardEventInit) =>
    act(() => {
      // (a browser's autofill sends a `keydown` that names no key)
      window.dispatchEvent(
        init ? new KeyboardEvent('keydown', init) : new Event('keydown')
      )
    })

  it('undoes on Ctrl+Z, and takes no harm from a key press without a key', () => {
    const undo = vi.fn()
    const errors = vi.fn((event: ErrorEvent) => event.preventDefault())
    window.addEventListener('error', errors)
    render(<UndoToastHost />)
    act(() => showUndoToast({ message: 'Deleted', undo }))
    screen.getByText('Deleted')

    press()
    press({ key: 'z' })
    expect(undo).not.toHaveBeenCalled()
    press({ key: 'z', ctrlKey: true })
    expect(undo).toHaveBeenCalledTimes(1)
    expect(errors).not.toHaveBeenCalled()
    window.removeEventListener('error', errors)
  })

  it('is closed by what showed it, but not once another took its place', () => {
    render(<UndoToastHost />)
    let close = () => {}
    act(() => {
      close = showUndoToast({ message: 'Saved', undo: vi.fn() })
    })
    act(() => close())
    expect(screen.queryByText('Saved')).toBeNull()
    act(() => {
      showUndoToast({ message: 'Deleted', undo: vi.fn() })
    })
    act(() => close())
    screen.getByText('Deleted')
  })
})
