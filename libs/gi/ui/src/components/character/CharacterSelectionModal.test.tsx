// @vitest-environment jsdom

import { SandboxStorage } from '@genshin-optimizer/common/database'
import { allCharacterKeys } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { i18n } from '@genshin-optimizer/gi/i18n'
import { theme } from '@genshin-optimizer/gi/theme'
import { ThemeProvider } from '@mui/material'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { I18nextProvider } from 'react-i18next'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import names from '../../../../dm-localization/assets/locales/en/charNames_gen.json'
import sheet from '../../../../dm-localization/assets/locales/en/sheet_gen.json'
import character from '../../../../localization/assets/locales/en/page_character.json'
import weapons from '../../../../localization/assets/locales/en/page_weapon.json'
import ui from '../../../../localization/assets/locales/en/ui.json'
import type { TeamSlot } from '../../util/newTeam'
import {
  CharacterMultiSelectionModal,
  CharacterSingleSelectionModal,
} from './CharacterSelectionModal'

vi.mock('./CharacterCard', () => ({ CharacterCard: () => null }))
vi.mock('@genshin-optimizer/gi/i18n', async () => ({
  i18n: (await import('i18next')).createInstance(),
}))

beforeAll(async () => {
  await i18n.init({
    lng: 'en',
    resources: {
      en: {
        charNames_gen: names,
        sheet_gen: sheet,
        page_character: character,
        page_weapon: weapons,
        ui,
      },
    },
  })
})

afterEach(() => {
  cleanup()
  localStorage.removeItem('gi.characterPicker.add')
  localStorage.removeItem('gi.characterPicker.team')
})

const NOBODY: TeamSlot[] = ['', '', '', '']
function renderPicker(multi = false, newTeam?: TeamSlot[]) {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  database.displayCharacter.set({ element: ['geo'], weaponType: ['bow'] })
  database.chars.getWithInitWeapon('Amber')
  const onSelect = vi.fn()
  const onHide = vi.fn()
  const props = { show: true, onSelect, onHide }
  render(
    <ThemeProvider theme={theme}>
      <I18nextProvider i18n={i18n}>
        <DatabaseContext.Provider
          value={{ database, databases: [database], setDatabase: vi.fn() }}
        >
          {multi ? (
            <CharacterMultiSelectionModal
              {...props}
              newTeam={newTeam}
              loadoutData={Array(4).fill(undefined)}
            />
          ) : (
            <CharacterSingleSelectionModal {...props} newFirst />
          )}
        </DatabaseContext.Provider>
      </I18nextProvider>
    </ThemeProvider>
  )
  const input = screen.getByRole('textbox')
  const search = (value: string) =>
    fireEvent.change(input, { target: { value } })
  const enter = () => fireEvent.keyDown(input, { key: 'Enter' })
  return { database, input, search, enter, onSelect, onHide }
}

const cards = () =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('[data-character]'))
const keys = () => cards().map((card) => card.getAttribute('data-character'))
const expectedCharacters = allCharacterKeys.filter((key) => key !== 'Somnia')

it.each([
  false,
  true,
])('excludes Somnia from the grid and search (multi = %s)', (multi) => {
  const { search, enter, onSelect } = renderPicker(multi)
  expect(keys().sort()).toEqual([...expectedCharacters].sort())
  search('Somnia')
  expect(keys()).toEqual([])
  enter()
  expect(onSelect).not.toHaveBeenCalled()
  expect(screen.getByText('No characters found')).toBeTruthy()
})

it('keeps the roster filters separate and groups existing matches after new ones', () => {
  const { database, input, search, enter, onSelect, onHide } = renderPicker()
  expect(cards()).toHaveLength(expectedCharacters.length)
  search('yo')
  expect(keys()[0]).toBe('Yoimiya')
  expect(keys()).not.toContain('Kaeya')
  search('Pyro Bow')
  expect(keys()).toEqual(expect.arrayContaining(['Lyney', 'Yoimiya']))
  expect(keys().at(-1)).toBe('Amber')
  expect(screen.getByText(/Already added/)).toBeTruthy()
  enter()
  expect(onSelect).not.toHaveBeenCalled()
  fireEvent.keyDown(input, { key: 'ArrowDown' })
  expect(document.activeElement).toBe(cards()[0])
  fireEvent.keyDown(cards()[0], { key: 'ArrowUp' })
  expect(document.activeElement).toBe(input)
  fireEvent.click(screen.getByLabelText('4-star'))
  expect(keys()).toEqual(['Amber'])
  expect(database.displayCharacter.get()).toMatchObject({
    element: ['geo'],
    weaponType: ['bow'],
  })
  fireEvent.click(cards()[0])
  expect(onSelect).toHaveBeenCalledWith('Amber')
  expect(onHide).toHaveBeenCalledOnce()
})

it('resets an empty combination and adds the matching Traveler variant with Enter', () => {
  const { search, enter, onSelect } = renderPicker()
  search('traveler hydro')
  fireEvent.click(screen.getByLabelText('Pyro'))
  enter()
  expect(onSelect).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Clear search and filters'))
  expect(cards()).toHaveLength(expectedCharacters.length)
  search('traveler hydro')
  enter()
  expect(onSelect).toHaveBeenCalledWith('TravelerHydro')
})

function chooseNation(name: string) {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Nation' }))
  fireEvent.click(screen.getByRole('option', { name }))
}

function orderByRelease(direction: 'Newest' | 'Oldest') {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: /Sort by/ }))
  fireEvent.click(
    screen.getByRole('option', {
      name: `Release version · ${direction} first`,
    })
  )
}

describe('a team’s picker', () => {
  it('starts with the newest characters, each with its version', () => {
    renderPicker(true, NOBODY)
    expect(keys().slice(0, 4)).toEqual([
      'Pingmo',
      'Qingping',
      'Anastasya',
      'Danica',
    ])
    expect(cards()[0].textContent).toContain('7.4')
    expect(cards()).toHaveLength(expectedCharacters.length)
    expect(screen.getByText('Release version ↓')).toBeTruthy()
  })

  it('still finds a typed name first, the newest of its matches before the others', () => {
    const { search } = renderPicker(true)
    search('ka')
    const found = keys()
    expect(found.slice(0, 3)).toEqual(['Kachina', 'Kaveh', 'KamisatoAyato'])
    // (2.8, with it only inside its name)
    expect(found.indexOf('ShikanoinHeizou')).toBeGreaterThan(
      found.indexOf('Kaeya')
    )
  })

  it('keeps the order that was picked in it before', () => {
    localStorage.setItem(
      'gi.characterPicker.team',
      JSON.stringify({ sort: 'az', filters: {}, expanded: false })
    )
    renderPicker(true, NOBODY)
    expect(keys()[0]).toBe('Aino')
  })

  it('is newest first with only filters kept from before', () => {
    localStorage.setItem(
      'gi.characterPicker.team',
      JSON.stringify({ filters: { element: ['pyro'] }, expanded: false })
    )
    renderPicker(true, NOBODY)
    expect(keys().slice(0, 2)).toEqual(['Nicole', 'Durin'])
  })

  it('leaves Add character in the order of names', () => {
    renderPicker()
    expect(keys()[0]).toBe('Aino')
  })
})

it('orders by debut version in either direction and shows each Traveler release', () => {
  const { search } = renderPicker(true)
  orderByRelease('Oldest')
  orderByRelease('Newest')
  expect(keys().slice(0, 4)).toEqual([
    'Pingmo',
    'Qingping',
    'Anastasya',
    'Danica',
  ])
  expect(keys()).not.toContain('Somnia')
  expect(keys().indexOf('KamisatoAyaka')).toBeGreaterThan(
    keys().indexOf('KamisatoAyato')
  )
  search('a')
  expect(keys().indexOf('Ganyu')).toBeLessThan(keys().indexOf('Amber'))
  search('traveler')
  expect(keys()[0]).toBe('TravelerCryo')
  expect(cards()[0].textContent).toContain('7.0')
  orderByRelease('Oldest')
  expect(keys().slice(2)).toEqual([
    'TravelerElectro',
    'TravelerDendro',
    'TravelerHydro',
    'TravelerPyro',
    'TravelerCryo',
  ])
  search('')
  expect(keys()[0]).toBe('Amber')
  expect(keys()).not.toContain('Somnia')
})

it('restores filters and sort separately for Add and team, without restoring searches or picks', () => {
  const team = renderPicker(true)
  chooseNation('Inazuma')
  fireEvent.click(screen.getByLabelText('Sword'))
  orderByRelease('Oldest')
  team.search('ayaka')
  team.enter()
  team.search('kazuha')
  cleanup()

  renderPicker()
  expect(cards()).toHaveLength(expectedCharacters.length)
  expect(keys()[0]).toBe('Aino')
  cleanup()

  renderPicker(true)
  expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('')
  expect(screen.getByText('Inazuma')).toBeTruthy()
  expect(screen.getByLabelText('Sword').getAttribute('aria-pressed')).toBe(
    'true'
  )
  expect(keys()).toContain('KamisatoAyaka')
  expect(keys().indexOf('KaedeharaKazuha')).toBeLessThan(
    keys().indexOf('KamisatoAyaka')
  )
  expect(
    cards().every((card) => card.getAttribute('aria-pressed') === 'false')
  ).toBe(true)
  fireEvent.click(screen.getByLabelText('Clear filters'))
  cleanup()

  renderPicker(true)
  expect(cards()).toHaveLength(expectedCharacters.length)
  expect(screen.getByText('Release version ↑')).toBeTruthy()
})

it('ignores malformed preferences and unknown options', () => {
  localStorage.setItem('gi.characterPicker.add', '{')
  renderPicker()
  expect(cards()).toHaveLength(expectedCharacters.length)
  cleanup()
  localStorage.setItem(
    'gi.characterPicker.add',
    JSON.stringify({
      sort: 'unknown',
      filters: { nation: 'missing', weaponType: ['removed'], element: 'pyro' },
    })
  )
  renderPicker()
  expect(keys()[0]).toBe('Aino')
  expect(cards()).toHaveLength(expectedCharacters.length)
})

it('uses the same nation for labels, filters and search when combat regions differ', () => {
  const { search } = renderPicker()
  chooseNation('Snezhnaya')
  expect(keys()).toContain('Odette')
  expect(keys()).toContain('Sandrone')
  search('snezhnaya sword')
  expect(keys()).toContain('Vesna')
  search('')
  chooseNation('Liyue')
  expect(keys()).toContain('Zibai')
  expect(
    screen.getByRole('button', { name: /Zibai, Geo, Sword, Liyue/ })
  ).toBeTruthy()
  chooseNation('All nations')
  search('Nod Krai')
  expect(keys()).toContain('Aino')
  expect(keys()).not.toContain('Zibai')
})

it('combines nation, element and weapon filters and includes unassigned characters', () => {
  const { search } = renderPicker()
  chooseNation('Inazuma')
  fireEvent.click(screen.getByLabelText('Sword'))
  fireEvent.click(screen.getByLabelText('Anemo'))
  expect(keys()).toContain('KaedeharaKazuha')
  expect(keys()).not.toContain('Jean')
  expect(keys()).not.toContain('KamisatoAyaka')
  expect(keys()).not.toContain('ShikanoinHeizou')
  chooseNation('Other')
  expect(keys()).toContain('TravelerAnemo')
  expect(keys()).not.toContain('KaedeharaKazuha')
  fireEvent.click(screen.getByLabelText('Clear filters'))
  expect(cards()).toHaveLength(expectedCharacters.length)
  search('Liyue pyro')
  expect(keys()).toContain('HuTao')
  expect(keys()).not.toContain('Amber')
})

it('keeps the grid stable and lets users replace one of four picks across searches', () => {
  const { input, search, enter, onSelect } = renderPicker(true)
  const initial = keys()
  search('bennett')
  enter()
  expect(keys()).toEqual(initial)
  expect(screen.getByLabelText('Remove Bennett from slot 1')).toBeTruthy()
  search('kaeya')
  fireEvent.click(cards()[0])
  expect(document.activeElement).toBe(input)
  expect(keys()).toEqual(initial)
  for (const name of ['ayaka', 'yelan']) {
    search(name)
    enter()
  }
  search('furina')
  expect(cards()[0].getAttribute('aria-disabled')).toBe('true')
  enter()
  expect(screen.getByLabelText('Remove Yelan from slot 4')).toBeTruthy()
  fireEvent.click(screen.getByLabelText('Remove Kaeya from slot 2'))
  enter()
  expect(screen.getByLabelText('Remove Furina from slot 2')).toBeTruthy()
  expect(onSelect).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Done'))
  expect(onSelect).toHaveBeenCalledWith([
    'Bennett',
    'Furina',
    'KamisatoAyaka',
    'Yelan',
  ])
})

it('a click beside the team picker keeps it open, with its picks', () => {
  const { search, enter, onSelect, onHide } = renderPicker(true)
  search('amber')
  enter()
  const backdrop = document.querySelector('.MuiBackdrop-root')
  expect(backdrop).not.toBeNull()
  fireEvent.click(backdrop!)
  expect(onHide).not.toHaveBeenCalled()
  expect(onSelect).not.toHaveBeenCalled()
  expect(screen.getByLabelText('Remove Amber from slot 1')).toBeTruthy()
})

describe('picking a team', () => {
  const pick = ({ search, enter }: ReturnType<typeof renderPicker>) => {
    for (const name of ['Hu Tao', 'Xingqiu']) {
      search(name)
      enter()
    }
  }
  const button = (name: string | RegExp) =>
    screen.getByRole('button', { name }) as HTMLButtonElement

  it('takes the picks with Done', () => {
    const picker = renderPicker(true)
    pick(picker)
    fireEvent.click(button(/^Done/))
    expect(picker.onSelect).toHaveBeenCalledExactlyOnceWith([
      'HuTao',
      'Xingqiu',
      '',
      '',
    ])
    expect(picker.onHide).toHaveBeenCalledOnce()
  })

  it('drops the picks when it is closed', () => {
    const picker = renderPicker(true)
    pick(picker)
    fireEvent.click(button('Close'))
    expect(picker.onHide).toHaveBeenCalledOnce()
    expect(picker.onSelect).not.toHaveBeenCalled()
  })

  it('clears a typed search with Escape, and closes without the picks with the next one', () => {
    const picker = renderPicker(true)
    pick(picker)
    picker.search('ben')
    fireEvent.keyDown(picker.input, { key: 'Escape' })
    expect((picker.input as HTMLInputElement).value).toBe('')
    expect(picker.onHide).not.toHaveBeenCalled()
    fireEvent.keyDown(picker.input, { key: 'Escape' })
    expect(picker.onHide).toHaveBeenCalledOnce()
    expect(picker.onSelect).not.toHaveBeenCalled()
  })

  it('starts with who is in the new team already, in their places', () => {
    const picker = renderPicker(true, ['', 'Bennett', '', ''])
    expect(button(/^Done/).disabled).toBe(false)
    pick(picker)
    fireEvent.click(button(/^Done/))
    expect(picker.onSelect).toHaveBeenCalledExactlyOnceWith([
      'HuTao',
      'Bennett',
      'Xingqiu',
      '',
    ])
  })

  it('has someone picked before a new team is made', () => {
    const picker = renderPicker(true, NOBODY)
    expect(button(/^Done/).disabled).toBe(true)
    picker.search('Hu Tao')
    picker.enter()
    expect(button(/^Done/).disabled).toBe(false)
  })
})
