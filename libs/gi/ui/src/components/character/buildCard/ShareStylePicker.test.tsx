// @vitest-environment jsdom

import { TEAM_LAYOUT_IDS } from '@genshin-optimizer/gi/share-picture'
import { fireEvent, render, screen } from '@testing-library/react'
import { ShareStylePicker, useShareStyle } from './ShareStylePicker'

function Picker() {
  const [style, setStyle] = useShareStyle('team')
  return (
    <>
      <output>{`${style.layout} ${style.colors}`}</output>
      <ShareStylePicker
        layouts={TEAM_LAYOUT_IDS}
        value={style}
        hue="#4cc2f1"
        onChange={setStyle}
        thumb={undefined}
      />
    </>
  )
}
const picked = () => screen.getByRole('status').textContent

describe('ShareStylePicker', () => {
  beforeEach(() => localStorage.clear())

  it('picks a layout and colors apart from each other, and keeps both', () => {
    const { unmount } = render(<Picker />)
    expect(picked()).toBe('sheet paper')
    fireEvent.click(screen.getByRole('radio', { name: 'Lineup' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Forest' }))
    expect(picked()).toBe('lineup forest')
    fireEvent.click(screen.getByRole('radio', { name: 'Rows' }))
    expect(picked()).toBe('rows forest')
    unmount()
    render(<Picker />)
    expect(picked()).toBe('rows forest')
  })

  it('goes from one to the next with the arrow keys', () => {
    render(<Picker />)
    const [layouts, colors] = screen.getAllByRole('radiogroup')
    fireEvent.keyDown(layouts, { key: 'ArrowRight' })
    expect(picked()).toBe('rows paper')
    expect(document.activeElement).toBe(
      screen.getByRole('radio', { name: 'Rows' })
    )
    fireEvent.keyDown(colors, { key: 'ArrowLeft' })
    expect(picked()).toBe('rows elementDark')
  })

  it('has one stop a group for the Tab key: the chosen one', () => {
    render(<Picker />)
    const stops = screen
      .getAllByRole('radio')
      .filter((radio) => radio.tabIndex === 0)
    expect(stops.map((radio) => radio.getAttribute('aria-checked'))).toEqual([
      'true',
      'true',
    ])
  })
})
