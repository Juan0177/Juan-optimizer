// @vitest-environment jsdom
// juanlab: find the best teams, tests of the mode, its switch and the weapon settings (the search itself is mocked)
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  button,
  database,
  findBestTeams,
  findThreeTeams,
  open,
  search,
  teamId,
} from './dialogTestKit'
import { readPrefs, writePrefs } from './prefs'
import { mode, openStygian } from './stygian/stygianTestKit'

const pick = (name: string) => fireEvent.click(mode(name))
const fill = () =>
  screen.getByLabelText('Build them from the free pieces') as HTMLInputElement
const slow = () => screen.queryByText(/The search is much slower/)
const lastArgs = () => findBestTeams.mock.calls.at(-1)![0]

describe('the mode of One team', () => {
  it('is Mixed at first, with the weapon settings and the rolls', async () => {
    await open()
    expect(mode('Mixed').getAttribute('aria-checked')).toBe('true')
    expect(button(/^Weapon settings/)).toBeTruthy()
    expect(screen.getByLabelText('TC build rolls')).toBeTruthy()
    await search()
    expect(lastArgs().mode).toBe('mixed')
  })

  it('My items only: who has no build is off, until the switch; then the search is said to be slower', async () => {
    await open()
    pick('My items only')
    expect(screen.queryByLabelText('TC build rolls')).toBeNull()
    expect(
      screen.queryByRole('button', { name: /^Weapon settings/ })
    ).toBeNull()
    const zhongli = () => button(/^Zhongli, /)
    expect(zhongli().disabled).toBe(true)
    expect(fill().checked).toBe(false)
    expect(slow()).toBeNull()
    fireEvent.click(fill())
    expect(slow()).toBeTruthy()
    expect(zhongli().disabled).toBe(false)
    expect(readPrefs()).toMatchObject({ mode: 'mine', fill: true })
    await search()
    expect(lastArgs()).toMatchObject({ mode: 'fill' })
    expect(lastArgs().pool).toContain('Zhongli')
    // (results of another mode)
    pick('Mixed')
    expect(screen.getByText('Recalculate')).toBeTruthy()
  })

  it('TC only is handed to the search', async () => {
    await open()
    pick('TC only')
    await search()
    expect(lastArgs().mode).toBe('tc')
  })

  it('the weapon settings are the open team’s KQM ones, saved as the window closes', async () => {
    await open()
    fireEvent.click(button(/^Weapon settings/))
    // (the dialog behind is hidden to the roles)
    expect(
      await screen.findByRole('button', { name: 'Clear selection' })
    ).toBeTruthy()
    fireEvent.change(await screen.findByRole('textbox'), {
      target: { value: 'FavoniusLance' },
    })
    const lance = await waitFor(() =>
      screen.getByRole('button', { name: 'Favonius Lance' })
    )
    const before = lance.getAttribute('aria-pressed')
    fireEvent.click(lance)
    expect(lance.getAttribute('aria-pressed')).not.toBe(before)
    fireEvent.click(
      screen.getByRole('button', { name: /^Refinement of Favonius Lance/ })
    )
    fireEvent.click(screen.getByRole('menuitem', { name: 'R2' }))
    fireEvent.keyDown(lance, { key: 'Escape' })
    await waitFor(() =>
      expect(database.teams.get(teamId)!.teamOpt?.kqm?.refinements).toEqual({
        FavoniusLance: 2,
      })
    )
    expect(
      database.teams
        .get(teamId)!
        .teamOpt!.kqm!.excludedWeapons!.includes('FavoniusLance')
    ).toBe(before === 'true')
  })
})

describe('the mode of Stygian Onslaught', () => {
  it('has its own weapon settings, kept by the browser, and hands all to the search', async () => {
    writePrefs({
      ...readPrefs(),
      mode: 'tc',
      weapons: { excludedWeapons: ['StaffOfHoma'], weaponList: 2 },
    })
    await openStygian()
    expect(mode('TC only').getAttribute('aria-checked')).toBe('true')
    fireEvent.click(button('Search'))
    await waitFor(() => expect(findThreeTeams).toHaveBeenCalled())
    expect(findThreeTeams.mock.calls[0]![0]).toMatchObject({
      mode: 'tc',
      weapons: { excludedWeapons: ['StaffOfHoma'] },
    })
  })

  it('My items only: a chosen one without a build is not counted', async () => {
    writePrefs({
      ...readPrefs(),
      mode: 'mine',
      mains: ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli'],
    })
    await openStygian()
    fireEvent.click(button('Search'))
    await waitFor(() => expect(findThreeTeams).toHaveBeenCalled())
    expect(findThreeTeams.mock.calls[0]![0].mains).toEqual([
      'HuTao',
      'Yelan',
      'Xingqiu',
    ])
  })

  it('the results have the button for their picture', async () => {
    await openStygian()
    expect(screen.queryByRole('button', { name: 'Share image' })).toBeNull()
    fireEvent.click(button('Search'))
    expect(
      await screen.findByRole('button', { name: 'Share image' })
    ).toBeTruthy()
  })
})
