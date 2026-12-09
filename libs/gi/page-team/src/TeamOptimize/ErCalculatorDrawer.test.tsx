// @vitest-environment jsdom

import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptEnergyCalculator } from '@genshin-optimizer/gi/db'
import { createTheme, Drawer, ThemeProvider } from '@mui/material'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EnergyGear } from './energyEstimate'
import type { EnergyFight } from './KqmEnergyCalculator'
import { calculatorDrawerZ, KqmEnergyCalculator } from './KqmEnergyCalculator'

vi.mock('@genshin-optimizer/gi/db-ui', () => ({
  useDBMeta: () => ({ gender: 'F' }),
}))
vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => ({
    t: (key: string, options?: string | Record<string, unknown>) => {
      let text =
        typeof options === 'string'
          ? options
          : String(options?.['defaultValue'] ?? key.split('.').at(-1))
      if (typeof options === 'object')
        for (const [k, v] of Object.entries(options))
          text = text.replaceAll(`{{${k}}}`, String(v))
      return text
    },
  }),
}))
vi.mock('./MemberAvatar', () => ({ MemberAvatar: () => null }))
vi.mock('@genshin-optimizer/gi/ui', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  CharacterName: ({ characterKey }: { characterKey: string }) => (
    <>{characterKey}</>
  ),
}))

afterEach(cleanup)

const keys: CharacterKey[] = ['Bennett', 'Xingqiu', 'Xiangling', 'Sucrose']
const members = keys.map((characterKey) => ({ characterKey }) as TeamOptMember)
const constellations = { Bennett: 6, Xingqiu: 6, Xiangling: 6, Sucrose: 6 }
// (Bennett may hold a Favonius: its catcher's select shows)
const gear: EnergyGear = {
  constellation: () => 6,
  weapons: (k) =>
    k === 'Bennett' ? [{ key: 'FavoniusSword', refinement: 5 }] : [],
}
const theme = createTheme({ palette: { mode: 'dark' } })
/** The calculator in its drawer, over a run window, as Team optimize opens it */
function InDrawer({ written = false }: { written?: boolean }) {
  const [settings, setSettings] = useState<TeamOptEnergyCalculator>(() => {
    const settings = defaultEnergyCalculator(
      keys,
      20,
      'Bennett',
      constellations
    )
    settings.enemyParticles = 0
    if (written)
      settings.timeline = {
        rotation: {
          members: keys,
          frames: 1200,
          repeat: true,
          active: [{ frame: 0, character: 'Bennett' }],
          events: [
            { kind: 'burst', frame: 50, character: 'Bennett', amount: 60 },
            {
              kind: 'particle',
              frame: 400,
              catcher: 'Bennett',
              element: 'pyro',
              amount: 10,
            },
          ],
        },
      }
    return settings
  })
  return (
    <ThemeProvider theme={theme}>
      <Drawer
        anchor="right"
        open
        sx={(t) => ({ zIndex: calculatorDrawerZ(t) })}
        data-testid="drawer"
      >
        <KqmEnergyCalculator
          members={members}
          kqm={undefined}
          gear={gear}
          settings={settings}
          setSettings={(update) => setSettings(update)}
          fromRotation
        />
      </Drawer>
    </ThemeProvider>
  )
}
const zIndex = (el: Element) => Number(getComputedStyle(el).zIndex)

/** The calculator in Automatic ER: read-only but for the fight's settings (`setFight`) */
function Automatic({ setFight }: { setFight?: (fight: EnergyFight) => void }) {
  const [settings, setSettings] = useState<TeamOptEnergyCalculator>(() =>
    defaultEnergyCalculator(keys, 20, 'Bennett', constellations)
  )
  return (
    <ThemeProvider theme={theme}>
      <KqmEnergyCalculator
        members={members}
        kqm={undefined}
        gear={gear}
        settings={settings}
        setSettings={(update) => setSettings(update)}
        readOnly
        setFight={
          setFight &&
          ((fight) => {
            setFight(fight)
            setSettings((s) => ({ ...s, ...fight }))
          })
        }
      />
    </ThemeProvider>
  )
}

describe('the ER calculator in Automatic ER', () => {
  it('sets the opponent above the members, the rest worked out from the rotation', () => {
    const setFight = vi.fn()
    render(<Automatic setFight={setFight} />)
    const rng = screen.getByRole('combobox', { name: 'Particle RNG' })
    const tabs = screen.getByRole('tablist', { name: 'Members' })
    // (the opponent first: before the members' tabs)
    expect(
      rng.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    fireEvent.mouseDown(rng)
    fireEvent.click(screen.getByRole('option', { name: 'Worst case' }))
    expect(setFight).toHaveBeenLastCalledWith({
      clearTime: 90,
      enemyParticles: 9,
      rng: 'worst',
    })
    expect(rng.textContent).toBe('Worst case')
    const clear = screen.getByRole('textbox', { name: 'Clear time' })
    expect((clear as HTMLInputElement).disabled).toBe(false)
    fireEvent.change(clear, { target: { value: '120' } })
    fireEvent.blur(clear)
    expect(setFight).toHaveBeenLastCalledWith({
      clearTime: 120,
      enemyParticles: 9,
      rng: 'worst',
    })
    // (the Electro interval and the members' inputs stay the rotation's)
    const electro = screen.getByRole('textbox', { name: 'Electro interval' })
    expect((electro as HTMLInputElement).disabled).toBe(true)
    const uses = screen.getByRole('textbox', { name: /Bennett.*skill uses/i })
    expect((uses as HTMLInputElement).disabled).toBe(true)
    expect(screen.getByText(/The opponent is yours to set/)).toBeTruthy()
  })

  it('keeps the opponent read-only too without a way to save it', () => {
    render(<Automatic />)
    const rng = screen.getByRole('combobox', { name: 'Particle RNG' })
    expect(rng.getAttribute('aria-disabled')).toBe('true')
    const clear = screen.getByRole('textbox', { name: 'Clear time' })
    expect((clear as HTMLInputElement).disabled).toBe(true)
  })
})

describe('the ER calculator in its drawer', () => {
  it('starts on Timed rotation with a written trace, the average and input controls kept', () => {
    render(<InDrawer written />)
    const method = within(
      screen.getByRole('radiogroup', { name: 'Calculation method' })
    )
    const timed = method.getByRole('radio', { name: 'Timed rotation' })
    expect(timed.getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText(/Timed rotation · 200% ER/)).toBeTruthy()
    fireEvent.click(method.getByRole('radio', { name: 'Rotation average' }))
    expect(method.getByRole('radio', { checked: true }).textContent).toBe(
      'Rotation average'
    )
    fireEvent.click(timed)
    expect(timed.getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText(/Timed rotation · 200% ER/)).toBeTruthy()
    const field = screen.getByRole('textbox', { name: /Bennett.*skill uses/i })
    fireEvent.change(field, { target: { value: '9' } })
    fireEvent.blur(field)
    expect(
      screen.getByText('Using rotation average with your edited energy inputs.')
    ).toBeTruthy()
    fireEvent.click(method.getByRole('radio', { name: 'Rotation average' }))
    expect((field as HTMLInputElement).value).toBe('9')
    fireEvent.click(timed)
    fireEvent.click(screen.getByRole('button', { name: 'Use rotation inputs' }))
    expect(screen.getByText(/Timed rotation · 200% ER/)).toBeTruthy()
  })

  it('explains how to unlock timed calculation without a written rotation', () => {
    render(<InDrawer />)
    const timed = screen.getByRole('radio', {
      name: 'Timed rotation',
    }) as HTMLButtonElement
    // (the default: the rotation average until there is a written rotation)
    expect(timed.getAttribute('aria-checked')).toBe('true')
    expect(
      screen.getByText(
        'Using rotation average until a playable written rotation is available.'
      )
    ).toBeTruthy()
    // (the average chosen: Timed rotation again only once a rotation is written)
    fireEvent.click(screen.getByRole('radio', { name: 'Rotation average' }))
    expect(timed.disabled).toBe(true)
    expect(
      screen.getByText('Write a playable rotation to use timed tracking.')
    ).toBeTruthy()
  })

  it('opens every select’s menu over the drawer, and a choice is taken', () => {
    render(<InDrawer />)
    const drawer = screen.getByTestId('drawer')
    const selects = within(drawer).getAllByRole('combobox')
    expect(selects.length).toBeGreaterThanOrEqual(3)
    selects.forEach((_, i) => {
      const select = within(drawer).getAllByRole('combobox')[i]
      const before = select.textContent
      fireEvent.mouseDown(select)
      const list = screen.getByRole('listbox')
      const menu = list.closest('.MuiPopover-root, .MuiMenu-root')!
      expect(zIndex(menu)).toBeGreaterThan(zIndex(drawer))
      const options = within(list).getAllByRole('option')
      const other = options.find(
        (o) =>
          o.getAttribute('aria-selected') !== 'true' &&
          o.getAttribute('aria-disabled') !== 'true'
      )
      if (!other) return fireEvent.keyDown(list, { key: 'Escape' })
      fireEvent.click(other)
      expect(within(drawer).getAllByRole('combobox')[i].textContent).not.toBe(
        before
      )
    })
  })
})
