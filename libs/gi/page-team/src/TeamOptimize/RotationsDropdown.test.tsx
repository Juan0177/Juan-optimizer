// @vitest-environment jsdom
import { createTheme, ThemeProvider } from '@mui/material'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  type OpenerChoice,
  PlayerSkillChoice,
  PlayerSkillDropdown,
  RotationsCountedTip,
  RotationsDropdown,
  type RotationTimingSettings,
  withOpenerCounted,
} from './RotationTiming'

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-i18next')>()
  return {
    ...actual,
    useTranslation: () => ({
      t: (
        _key: string,
        opts?: string | { defaultValue?: string; [k: string]: unknown }
      ) => {
        if (typeof opts === 'string') return opts
        let out = opts?.defaultValue ?? _key
        if (opts)
          for (const [k, v] of Object.entries(opts))
            if (k !== 'defaultValue')
              out = out.replaceAll(`{{${k}}}`, String(v))
        return out
      },
    }),
  }
})

const theme = createTheme({ palette: { mode: 'dark' } })
const wrap = (node: ReactNode) => (
  <ThemeProvider theme={theme}>{node}</ThemeProvider>
)

afterEach(cleanup)

describe('RotationsDropdown', () => {
  it('says which rotations Steady DPS counts, also with a Burst every 3rd rotation', () => {
    render(wrap(<RotationsCountedTip steadyLabel="Steady DPS (rot 3–4)" />))
    const tip = document.body.textContent ?? ''
    expect(tip).toContain('Played 4 times in a row, rotations 3–4 averaged')
    expect(tip).toContain('5 played, rotations 3–5 averaged')
  })

  const dropdown = (
    timing: RotationTimingSettings,
    opener?: OpenerChoice,
    variant: 'pill' | 'outlined' | 'field' = 'outlined'
  ) => {
    const onChange = vi.fn()
    render(
      wrap(
        <RotationsDropdown
          timing={timing}
          opener={opener}
          onChange={onChange}
          variant={variant}
        />
      )
    )
    const button = screen.getByRole('button', { name: /^Rotations counted: / })
    return {
      onChange,
      says: () =>
        button.getAttribute('aria-label')!.replace('Rotations counted: ', ''),
      open: () => fireEvent.click(button),
    }
  }
  const choice = (name: RegExp) => screen.getByRole('menuitemradio', { name })
  const chosen = () =>
    screen
      .getAllByRole('menuitemradio', { checked: true })
      .map((item) => item.textContent)

  it('is Steady DPS by default; the first few from the start keep the other timing fields', async () => {
    const { says, open, onChange } = dropdown({ edits: {}, swapFrames: 8 })
    expect(says()).toBe('Steady DPS (rot 3–4)')
    open()
    expect(chosen()).toEqual(['Steady DPS (rot 3–4)default'])
    fireEvent.click(choice(/First 2 rotations/))
    // (said at once: what it changes takes a while)
    expect(says()).toBe('First 2 rotations')
    expect(onChange).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({
        edits: {},
        swapFrames: 8,
        rotations: 2,
      })
    )
  })

  it('goes back to Steady DPS by clearing the rotations', async () => {
    const { says, open, onChange } = dropdown({ edits: {}, rotations: 3 })
    expect(says()).toBe('First 3 rotations')
    open()
    // (no first rotation written apart: nothing to count or not)
    expect(chosen()).toEqual(['First 3 rotations'])
    expect(screen.queryByText(/opener/)).toBeNull()
    fireEvent.click(choice(/Steady DPS/))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ edits: {} }))
  })

  it.each([
    'pill',
    'outlined',
    'field',
  ] as const)('says whether the opener is counted, and changes it (%s)', async (variant) => {
    const onCounted = vi.fn()
    const timing = { edits: {}, rotations: 6 }
    const before = dropdown(timing, { isCounted: false, onCounted }, variant)
    expect(before.says()).toBe('First 6 rotations, opener not counted')
    before.open()
    expect(chosen()).toEqual([
      'First 6 rotations',
      expect.stringMatching(/^Not countedPlayed before the start as a setup/),
    ])
    fireEvent.click(choice(/^Counted It is the first of the 6/))
    expect(before.says()).toBe('First 6 rotations, opener counted')
    await waitFor(() => expect(onCounted).toHaveBeenLastCalledWith(true))
    expect(before.onChange).not.toHaveBeenCalled()
    cleanup()

    const after = dropdown(timing, { isCounted: true, onCounted }, variant)
    expect(after.says()).toBe('First 6 rotations, opener counted')
    after.open()
    fireEvent.click(choice(/^Not counted/))
    await waitFor(() => expect(onCounted).toHaveBeenLastCalledWith(false))
  })

  it('at the steady pace says that the opener is not counted, with nothing to choose', () => {
    const opener = { isCounted: false, onCounted: vi.fn() }
    const { says, open } = dropdown({ edits: {} }, opener)
    expect(says()).toBe('Steady DPS (rot 3–4)')
    open()
    expect(screen.getByText(/^Not counted: played once before/)).toBeTruthy()
    expect(chosen()).toEqual(['Steady DPS (rot 3–4)default'])
  })

  it('opens on the rotations chosen, not on the opener’s choice', () => {
    const opener = { isCounted: true, onCounted: vi.fn() }
    dropdown({ edits: {}, rotations: 2 }, opener).open()
    expect(document.activeElement?.textContent).toBe('First 2 rotations')
  })
})

describe('withOpenerCounted', () => {
  it('leaves nothing behind where the opener is not counted', () => {
    const timing = { edits: {}, rotations: 6 }
    const counted = { ...timing, countOpener: true }
    expect(withOpenerCounted(timing, true)).toEqual(counted)
    expect(withOpenerCounted(counted, false)).toStrictEqual(timing)
  })
})

describe('PlayerSkillDropdown', () => {
  it('shows Pro by default and saves Normal, keeping the other timing fields', async () => {
    const onChange = vi.fn()
    render(
      wrap(
        <PlayerSkillDropdown
          timing={{ edits: {}, rotations: 6 }}
          onChange={onChange}
          variant="outlined"
        />
      )
    )
    fireEvent.click(screen.getByRole('button', { name: /Player skill: Pro/i }))
    // (the frames late at each input, for Normal and Casual)
    expect(screen.getByText('After a Burst')).toBeTruthy()
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Normal/i }))
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({
        edits: {},
        rotations: 6,
        playerSkill: 'normal',
      })
    )
  })

  it('returns to Pro by clearing the setting', async () => {
    const onChange = vi.fn()
    render(
      wrap(
        <PlayerSkillDropdown
          timing={{ edits: {}, playerSkill: 'casual' }}
          onChange={onChange}
        />
      )
    )
    fireEvent.click(
      screen.getByRole('button', { name: /Player skill: Casual/i })
    )
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Pro/i }))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ edits: {} }))
  })
})

describe('PlayerSkillChoice', () => {
  it('has the three side by side, and shows the one chosen at once', async () => {
    const onChange = vi.fn()
    const timing = { edits: {}, rotations: 6, playerSkill: 'casual' as const }
    render(wrap(<PlayerSkillChoice timing={timing} onChange={onChange} />))
    const radio = (name: string) => screen.getByRole('radio', { name })
    expect(radio('Casual').getAttribute('aria-checked')).toBe('true')
    fireEvent.click(radio('Normal'))
    expect(radio('Normal').getAttribute('aria-checked')).toBe('true')
    expect(onChange).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith({
        ...timing,
        playerSkill: 'normal',
      })
    )
    fireEvent.click(radio('Pro'))
    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith({ edits: {}, rotations: 6 })
    )
  })
})
