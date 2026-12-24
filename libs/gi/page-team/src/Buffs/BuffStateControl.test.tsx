// @vitest-environment jsdom
import type { MemberPageState } from '@genshin-optimizer/engine/team'
import { theme } from '@genshin-optimizer/gi/theme'
import type { BuffOption } from '@genshin-optimizer/gi/ui'
import { BuffStateText } from '@genshin-optimizer/gi/ui'
import { ThemeProvider } from '@mui/material'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BuffRow } from './BuffRow'
import { BuffStateControl } from './BuffStateControl'

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (key: string, text?: string | { defaultValue?: string }) =>
      (typeof text === 'string' ? text : text?.defaultValue) ?? key,
  }),
}))
afterEach(cleanup)

const ON: BuffOption[] = [{ value: 'on', name: 'On' }]
const STACKS: BuffOption[] = ['1', '2', '3'].map((value) => ({
  value,
  name: `${value} stacks`,
}))
/** On by a rule, unless told otherwise */
const state = (over: Partial<MemberPageState> = {}): MemberPageState => ({
  value: 'on',
  automatic: { value: 'on', from: 'rule' },
  byHand: false,
  timed: false,
  ...over,
})
function control(options: BuffOption[], buffState: MemberPageState) {
  const onChange = vi.fn()
  render(
    <ThemeProvider theme={theme}>
      <span id="burst">Burst</span>
      <BuffStateControl
        labelledBy="burst"
        options={options}
        state={buffState}
        onChange={onChange}
      />
    </ThemeProvider>
  )
  return onChange
}

describe('the switch of a buff', () => {
  it('sets it by hand, and back to what is automatic', () => {
    const off = control(ON, state())
    fireEvent.click(screen.getByLabelText('Burst'))
    expect(off).toHaveBeenLastCalledWith('')
    cleanup()
    const on = control(ON, state({ value: '', byHand: true }))
    fireEvent.click(screen.getByLabelText('Burst'))
    expect(on).toHaveBeenLastCalledWith('on')
  })

  it('is a menu when the buff has several states', () => {
    const onChange = control(
      STACKS,
      state({ value: '2', automatic: { value: '2', from: 'rule' } })
    )
    fireEvent.click(screen.getByLabelText(/Burst/))
    fireEvent.click(screen.getByText('3 stacks'))
    expect(onChange).toHaveBeenLastCalledWith('3')
  })
})

describe('the row of a buff', () => {
  function row(buffState: MemberPageState) {
    cleanup()
    const onChange = vi.fn()
    render(
      <ThemeProvider theme={theme}>
        <BuffRow
          entry={{
            key: 'burst',
            owner: 'Bennett',
            talent: 'burst',
            states: ON,
            fields: {},
          }}
          state={buffState}
          onChange={onChange}
          data={undefined}
          settling={false}
          worth={null}
          disabled={false}
        />
      </ThemeProvider>
    )
    return onChange
  }

  it('offers Reset only once it is set by hand over something automatic', () => {
    row(state())
    expect(screen.queryByText('Reset')).toBeNull()
    row(state({ automatic: { value: '' }, byHand: true }))
    expect(screen.queryByText('Reset')).toBeNull()
    const onChange = row(state({ value: '', byHand: true }))
    fireEvent.click(screen.getByText('Reset'))
    expect(onChange).toHaveBeenLastCalledWith('on')
  })
})

describe('the state of a buff the rotation times', () => {
  const timed = (value: string) =>
    state({
      value,
      automatic: { value, from: 'rotation', share: 1 },
      timed: true,
    })
  const text = (options: BuffOption[], value: string) => {
    cleanup()
    const { container } = render(
      <ThemeProvider theme={theme}>
        <BuffStateText options={options} state={timed(value)} />
      </ThemeProvider>
    )
    expect(container.querySelector('input, button')).toBeNull()
    return container.textContent
  }

  it('is said, with nothing to set', () => {
    expect(text(ON, 'on')).toBe('On')
    expect(text(ON, '')).toBe('Off')
    expect(text(STACKS, '2')).toBe('2 stacks')
    // (a count the sheet does not list)
    expect(text(STACKS, '52')).toBe('52')
  })
})
