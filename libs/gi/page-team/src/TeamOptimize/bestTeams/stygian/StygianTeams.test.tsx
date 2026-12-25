// @vitest-environment jsdom
// juanlab: three teams for Stygian Onslaught, tests of its page (the search itself is mocked)
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { frameDataKey, writeStored } from '../../rotationStore'
import {
  button,
  Dialog,
  database,
  findThreeTeams,
  loadRotationLibrary,
  open,
  rollSelect,
  searchMainRolls,
} from '../dialogTestKit'
import { readPrefs } from '../prefs'
import { entry, libraryOf, libraryTeam, stored, TEXT } from '../testTeams'
import type { FindThreeTeamsArgs } from './searchThree'
import {
  BLADE,
  bosses,
  described,
  held,
  MAINS,
  makesTeams,
  mode,
  noTeam,
  off,
  onDay,
  openStygian,
  Page,
  ready,
  results,
  rowAt,
  rows,
  SHELL,
  saveButton,
  searchThree,
  stale,
  TAG,
  TEAMS,
  three,
  threeRows,
  trioRow,
  WOLF,
} from './stygianTestKit'

// (every boss of the season has its fight modelled: the tag is tried on one taken as if not)
vi.mock('./season', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  hpOverDps: (bossId: number) => bossId === 1009061,
}))

describe('before the search', () => {
  it('the season’s three bosses, HP ÷ DPS beside the only one not simulated', async () => {
    await openStygian()
    expect(screen.getByText('This season · Frostblade Clash')).toBeTruthy()
    const items = within(bosses()).getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(items[0]!.textContent).toContain('Chimeric Shellspinner')
    expect(items[1]!.textContent).toContain('Guardian Blade of Drifting Snow')
    expect(items[2]!.textContent).toContain('Glacial Wolf')
    expect(items.map((li) => !!within(li).queryByText(TAG))).toEqual([
      false,
      false,
      true,
    ])
  })

  it('between seasons the next one is shown as upcoming', async () => {
    onDay('2020-01-01')
    await openStygian()
    expect(screen.getByText(/^Next season · .+ · from /)).toBeTruthy()
    expect(screen.queryByText(/^This season/)).toBeNull()
    expect(within(bosses()).getAllByRole('listitem')).toHaveLength(3)
  })

  it('with no season, a message and no Search', async () => {
    onDay('2040-01-01')
    render(<Page />)
    expect(
      await screen.findByText('No Stygian Onslaught season under way or coming')
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Search' })).toBeNull()
    expect(screen.queryByRole('list', { name: 'Bosses' })).toBeNull()
  })

  it('with 2 on-field characters Search is off, and says why', async () => {
    await openStygian()
    expect(button('Search').getAttribute('aria-describedby')).toBeNull()
    fireEvent.click(button('Remove Yelan'))
    expect(button('Search').disabled).toBe(true)
    expect(described(button('Search'))).toBe('Choose at least 3 characters')
    fireEvent.click(button('Add an on-field character'))
    fireEvent.click(button('pick Furina'))
    expect(button('Search').disabled).toBe(false)
    expect(readPrefs().mains).toEqual(['HuTao', 'Xingqiu', 'Furina'])
  })

  it('fewer than three to preselect: those, and the reason', async () => {
    // (Furina has teams, but no real build)
    loadRotationLibrary.mockResolvedValue(
      libraryOf(
        entry(libraryTeam, TEXT),
        entry(['Furina', 'Yelan', 'Xingqiu', 'Zhongli'], TEXT)
      )
    )
    render(<Page />)
    await screen.findByRole('button', { name: 'Remove Hu Tao' })
    expect(screen.getAllByRole('button', { name: /^Remove / })).toHaveLength(1)
    expect(described(button('Search'))).toBe('Choose at least 3 characters')
    expect(readPrefs().mains).toBeUndefined()
  })

  it('has no lock control, and the on-field ones are not among the companions', async () => {
    await openStygian()
    const group = screen.getByRole('group', { name: 'Characters to consider' })
    expect(
      within(group).getByRole('button', { name: 'Zhongli, TC' })
    ).toBeTruthy()
    expect(
      within(group).queryByRole('button', { name: /^Hu Tao, / })
    ).toBeNull()
    expect(
      screen.queryByRole('button', { name: /^Always in the team/ })
    ).toBeNull()
    fireEvent.click(button('Remove Yelan'))
    expect(
      within(group)
        .getByRole('button', { name: 'Yelan, build' })
        .getAttribute('aria-pressed')
    ).toBe('true')
  })

  it('the characters and their constellations are “One team”’s too', async () => {
    const dialog = await open()
    fireEvent.click(button('Zhongli, TC'))
    dialog.unmount()
    const view = await openStygian()
    expect(button('Zhongli, TC').getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(await screen.findByRole('button', { name: 'Furina, TC' }))
    fireEvent.click(button(/^Constellation: Furina, /))
    fireEvent.click(await screen.findByRole('menuitem', { name: /^C2/ }))
    fireEvent.click(button('Remove Yelan'))
    view.unmount()
    await open()
    expect(button('Zhongli, TC').getAttribute('aria-pressed')).toBe('false')
    const furina = await screen.findByRole('button', { name: 'Furina, TC' })
    expect(furina.getAttribute('aria-pressed')).toBe('true')
    expect(button('Constellation: Furina, C2')).toBeTruthy()
    // (and what the dialog writes keeps what the page wrote)
    fireEvent.click(button('Zhongli, TC'))
    expect(readPrefs()).toMatchObject({
      mains: ['HuTao', 'Xingqiu'],
      constellations: { Furina: 2 },
      ignored: [],
    })
  })

  it('an on-field character without a real build has its constellation to choose', async () => {
    await openStygian()
    fireEvent.click(button('Add an on-field character'))
    fireEvent.click(button('pick Furina'))
    expect(
      screen.queryByRole('button', { name: /^Constellation: Yelan/ })
    ).toBeNull()
    fireEvent.click(button(/^Constellation: Furina, /))
    fireEvent.click(await screen.findByRole('menuitem', { name: /^C3/ }))
    await searchThree()
    expect(findThreeTeams.mock.calls[0]![0].constellations).toEqual({
      Furina: 3,
    })
    fireEvent.click(button('Constellation: Furina, C3'))
    fireEvent.click(await screen.findByRole('menuitem', { name: /^C4/ }))
    expect(stale()).toBeTruthy()
  })

  it('“Same as the main” has no number, and Custom can follow it', async () => {
    await openStygian()
    expect(rollSelect().textContent).toBe('Same as the main')
    fireEvent.mouseDown(rollSelect())
    expect(screen.getAllByRole('option')[0]!.textContent).toBe(
      'Same as the main'
    )
    fireEvent.click(screen.getByRole('option', { name: 'Custom' }))
    const field = screen.getByLabelText(
      'Useful rolls (10-45)'
    ) as HTMLInputElement
    expect(Number(field.value)).toBeGreaterThanOrEqual(10)
    expect(Number(field.value)).toBeLessThanOrEqual(45)
  })

  it('says when there are too few characters for three teams', async () => {
    await openStygian()
    expect(
      screen.getByText(/^Three teams take 12 characters: there are 4/)
    ).toBeTruthy()
    // (with too few on-field ones, that comes first)
    fireEvent.click(button('Remove Yelan'))
    expect(screen.getByText('Choose at least 3 characters')).toBeTruthy()
    expect(screen.queryByText(/^Three teams take/)).toBeNull()
    fireEvent.click(button('Add an on-field character'))
    fireEvent.click(button('pick Yelan'))
    expect(screen.getByText(/^Three teams take/)).toBeTruthy()
    fireEvent.click(button('All'))
    expect(screen.queryByText(/^Three teams take/)).toBeNull()
  })

  it('says it above Save, which stays in line with Search', async () => {
    await openStygian({ onSave: makesTeams() })
    await searchThree()
    expect(
      screen
        .getByText(/^Three teams take 12 characters/)
        .compareDocumentPosition(saveButton()) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it('two elements of the Traveler are one character for three teams', async () => {
    database.chars.getWithInitWeapon('TravelerAnemo')
    database.chars.getWithInitWeapon('TravelerGeo')
    await openStygian()
    expect(
      screen.getByText(/^Three teams take 12 characters: there are 5/)
    ).toBeTruthy()
  })

  it('data that cannot be read says so and can be read again', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const clone = vi.spyOn(database, 'clone').mockImplementation(() => {
      throw new Error('broken')
    })
    render(<Page />)
    expect(
      await screen.findByText('The team and the characters could not be read.')
    ).toBeTruthy()
    expect(button('Search').disabled).toBe(true)
    clone.mockRestore()
    errors.mockRestore()
    fireEvent.click(button('Try again'))
    await ready()
  })
})

describe('the search', () => {
  it('is given the choices, the season’s bosses in their order and the library', async () => {
    const before = stored(database)
    await openStygian()
    fireEvent.click(mode('Dire · Lv. 110'))
    await searchThree()
    const args = findThreeTeams.mock.calls[0]![0] as FindThreeTeamsArgs
    expect(args.mains).toEqual(MAINS)
    expect(args.pool).toEqual(['Zhongli'])
    expect(args.bosses.map((b) => b.id)).toEqual([SHELL, BLADE, WOLF])
    expect(args.difficulty).toBe('dire')
    expect(args.roll).toEqual({ kind: 'main' })
    expect(Object.keys(args.library)).toEqual(MAINS)
    expect(args.database).toBe(database)
    expect(stored(database)).toBe(before)
  })

  it('names the team it tries; a time that is only HP ÷ DPS has its tag meanwhile', async () => {
    const run = held()
    await openStygian()
    fireEvent.click(button('Search'))
    await run.started()
    expect(document.activeElement).toBe(button('Stop'))
    act(() =>
      run.args().onProgress!({
        stage: 'estimate',
        done: 3,
        total: 40,
        members: TEAMS[BLADE]!,
        rows: threeRows(),
      })
    )
    expect(screen.getByText('Estimating 3 of 40')).toBeTruthy()
    // (the avatars show it, their names are for a screen reader)
    const names = screen.getByText('Trying: Chasca, Bennett, Furina, Ororon')
    expect(names.style.position).toBe('absolute')
    // (the short runs take most of the time: 0.85 × 3 ÷ 40)
    expect(document.title).toMatch(/^6% · /)
    const time = rowAt(2).getByText('2:15')
    expect(within(time.parentElement!).getByText(TAG)).toBeTruthy()
    expect(rowAt(0).queryByText(TAG)).toBeNull()
    expect(within(bosses()).getByText(TAG)).toBeTruthy()
    // (what it was given cannot be changed under it)
    expect(button('Remove Yelan').disabled).toBe(true)
    expect(mode('Dire · Lv. 110').disabled).toBe(true)
    act(() =>
      run.args().onProgress!({
        stage: 'full',
        done: 1,
        total: 3,
        rows: threeRows(),
      })
    )
    expect(document.title).toMatch(/^90% · /)
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull()
    await run.end(three())
    expect(screen.queryByText(/^Trying/)).toBeNull()
  })

  it('its results come into view as it starts, and only then', async () => {
    const seen: Element[] = []
    Element.prototype.scrollIntoView = function () {
      seen.push(this)
    }
    try {
      const run = held()
      await openStygian()
      expect(seen).toHaveLength(0)
      fireEvent.click(button('Search'))
      await run.started()
      expect(seen).toHaveLength(1)
      expect(seen[0]!.contains(results())).toBe(true)
      await run.end(three())
      expect(seen).toHaveLength(1)
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    }
  })

  it('stopped: what was found stays, Save is off', async () => {
    const run = held()
    const onSave = makesTeams()
    await openStygian({ onSave })
    fireEvent.click(button('Search'))
    await run.started()
    fireEvent.click(button('Stop'))
    expect(run.args().isCancelled!()).toBe(true)
    expect(button('Stop').disabled).toBe(true)
    await run.end(
      three({
        rows: [
          trioRow(SHELL, 92),
          trioRow(BLADE, 108),
          trioRow(WOLF, 135, { settled: false }),
        ],
        interrupted: true,
      })
    )
    expect(rows()).toHaveLength(3)
    expect(screen.getByText(/^Stopped: the best teams/)).toBeTruthy()
    expect(off(saveButton())).toBe(true)
    fireEvent.click(saveButton())
    expect(onSave).not.toHaveBeenCalled()
    expect(button('Search').disabled).toBe(false)
  })

  it('waits for what “One team” is working out', async () => {
    let free!: (rolls: undefined) => void
    searchMainRolls.mockImplementation(
      () => new Promise((resolve) => (free = resolve))
    )
    const dialog = render(<Dialog />)
    await waitFor(() => expect(searchMainRolls).toHaveBeenCalled())
    dialog.unmount()
    await openStygian()
    fireEvent.click(button('Search'))
    // (long enough to have started)
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)))
    expect(findThreeTeams).not.toHaveBeenCalled()
    await act(async () => free(undefined))
    await waitFor(() => expect(findThreeTeams).toHaveBeenCalledTimes(1))
  })

  it('stopped while it waits its turn: it never starts', async () => {
    let free!: (rolls: undefined) => void
    searchMainRolls.mockImplementation(
      () => new Promise((resolve) => (free = resolve))
    )
    const dialog = render(<Dialog />)
    await waitFor(() => expect(searchMainRolls).toHaveBeenCalled())
    dialog.unmount()
    await openStygian()
    fireEvent.click(button('Search'))
    fireEvent.click(button('Stop'))
    await act(async () => free(undefined))
    expect(
      await screen.findByText('Stopped before the first full calculation')
    ).toBeTruthy()
    expect(findThreeTeams).not.toHaveBeenCalled()
  })

  it('fewer than three usable mains: names who has no team, the bosses covered stay', async () => {
    findThreeTeams.mockResolvedValue(
      three({
        rows: [trioRow(SHELL, 92), noTeam(BLADE), trioRow(WOLF, 135)],
        beaten: 1,
        total: undefined,
        without: ['Xingqiu'],
      })
    )
    await openStygian()
    await searchThree()
    expect(screen.getByText('No team possible for: Xingqiu')).toBeTruthy()
    expect(screen.getByText('Teams for 2 of 3 bosses')).toBeTruthy()
    expect(
      rows().filter((li) => within(li).queryByText(/^\d:\d\d$/))
    ).toHaveLength(2)
    expect(rowAt(2).getByText(TAG)).toBeTruthy()
  })

  it('one that fails says so and can be tried again', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    findThreeTeams.mockRejectedValueOnce(new Error('broken'))
    await openStygian()
    fireEvent.click(button('Search'))
    await screen.findByText('The search failed. Try again.')
    await searchThree()
    expect(screen.queryByText(/The search failed/)).toBeNull()
  })

  it('goes on with the page left, and is found there again', async () => {
    const run = held()
    const view = await openStygian()
    fireEvent.click(button('Search'))
    await run.started()
    view.unmount()
    expect(run.args().isCancelled!()).toBe(false)
    act(() =>
      run.args().onProgress!({
        stage: 'full',
        done: 1,
        total: 3,
        rows: threeRows(),
      })
    )
    const again = render(<Page />)
    expect(button('Stop').disabled).toBe(false)
    expect(within(results()).getByText('1:32')).toBeTruthy()
    // (one at a time)
    expect(button('Search').disabled).toBe(true)
    again.unmount()
    await run.end(three())
    render(<Page />)
    expect(rows()).toHaveLength(3)
    expect(stale()).toBeNull()
    await ready()
    expect(stale()).toBeNull()
    expect(findThreeTeams).toHaveBeenCalledTimes(1)
  })

  it('can be stopped from the page opened again; what was found stays', async () => {
    const run = held()
    const view = await openStygian()
    fireEvent.click(button('Search'))
    await run.started()
    view.unmount()
    const again = render(<Page />)
    fireEvent.click(button('Stop'))
    expect(run.args().isCancelled!()).toBe(true)
    await run.end(three({ interrupted: true }))
    again.unmount()
    render(<Page />)
    expect(rows()).toHaveLength(3)
    expect(screen.getByText(/^Stopped: the best teams/)).toBeTruthy()
  })

  it('a team’s tab opened meanwhile is no change', async () => {
    const run = held()
    const view = await openStygian()
    fireEvent.click(button('Search'))
    await run.started()
    view.unmount()
    // (what a tab stores by itself)
    writeStored(database, frameDataKey, '{}')
    await run.end(three())
    render(<Page />)
    expect(stale()).toBeNull()
    writeStored(database, frameDataKey, null)
  })

  it('data changed while it was left: marked', async () => {
    const run = held()
    const view = await openStygian()
    fireEvent.click(button('Search'))
    await run.started()
    view.unmount()
    database.chars.set('Yelan', { constellation: 6 })
    await run.end(three())
    render(<Page />)
    expect(stale()).toBeTruthy()
  })

  it('meanwhile “One team” says why it waits, and can stop it', async () => {
    const run = held()
    const view = await openStygian()
    fireEvent.click(button('Search'))
    await run.started()
    view.unmount()
    render(<Dialog />)
    expect(
      await screen.findByText(/^The Stygian Onslaught search is under way/)
    ).toBeTruthy()
    expect(button('Search').disabled).toBe(true)
    fireEvent.click(button('Stop'))
    expect(run.args().isCancelled!()).toBe(true)
    await run.end(three({ interrupted: true }))
    expect(screen.queryByText(/^The Stygian Onslaught search/)).toBeNull()
    await ready()
  })

  it('the total is the sum of the times shown', async () => {
    await openStygian()
    await searchThree()
    expect(
      within(screen.getByText('Total').parentElement!).getByText('5:35')
    ).toBeTruthy()
  })
})
