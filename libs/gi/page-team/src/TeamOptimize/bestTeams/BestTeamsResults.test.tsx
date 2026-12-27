// @vitest-environment jsdom
// juanlab: find the best teams, tests of the dialog's results and of a running search (the search itself is mocked)

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  button,
  choose,
  Dialog,
  findBestTeams,
  heldSearch,
  onClose,
  open,
  openTeamIs,
  outcome,
  results,
  row,
  rows,
  search,
  searchMainRolls,
  second,
  third,
} from './dialogTestKit'
import { libraryTeam, TEXT } from './testTeams'

describe('the results', () => {
  it('shows three rows with the gap to the first, the sources and the adapted label', async () => {
    await open()
    await search()
    expect(rows()).toHaveLength(3)
    expect(within(rows()[0]!).getByText('84,200')).toBeTruthy()
    expect(within(rows()[0]!).getByText('ready rotation')).toBeTruthy()
    expect(within(rows()[0]!).getByText('TC 14/28')).toBeTruthy()
    // (each member's constellation, beside its name)
    expect(
      ['C1', 'C0', 'C6', 'C2'].map((c) => within(rows()[0]!).getByText(c))
    ).toHaveLength(4)
    expect(within(rows()[0]!).getAllByText('build')).toHaveLength(3)
    expect(within(rows()[0]!).queryByText(/%$/)).toBeNull()
    expect(within(rows()[1]!).getByText('−2.7%')).toBeTruthy()
    expect(within(rows()[2]!).getByText('adapted rotation')).toBeTruthy()
    expect(within(rows()[2]!).queryByText('ready rotation')).toBeNull()
  })

  it('marks the open team’s row and says how many teams were tried', async () => {
    openTeamIs(second().members)
    await open()
    await search()
    expect(within(rows()[1]!).getByText('Current team')).toBeTruthy()
    expect(within(rows()[0]!).queryByText('Current team')).toBeNull()
    expect(screen.getByText('The best of the 37 teams tried')).toBeTruthy()
  })

  it('adds the open team under the top 5 without a place (more may lie between), and never an estimate', async () => {
    openTeamIs(second().members)
    findBestTeams.mockResolvedValue(
      outcome({
        rows: [
          row(),
          third(),
          row({ dps: 78000, members: ['HuTao', 'Yelan', 'Layla', 'Bennett'] }),
          row({ dps: 77000, members: ['HuTao', 'Yelan', 'Amber', 'Bennett'] }),
          row({ dps: 76000, members: ['HuTao', 'Yelan', 'Mona', 'Bennett'] }),
          row({ dps: 75000, members: ['HuTao', 'Yelan', 'Sayu', 'Bennett'] }),
          second(),
          row({
            dps: 99999,
            stage: 'estimate',
            members: ['HuTao', 'Yelan', 'Lisa', 'Bennett'],
          }),
        ],
      })
    )
    await open()
    await search()
    expect(rows()).toHaveLength(6)
    expect(within(rows()[5]!).getByText('Current team')).toBeTruthy()
    expect(within(rows()[4]!).getByText('5')).toBeTruthy()
    expect(within(rows()[5]!).queryByText(/^\d$/)).toBeNull()
    expect(within(rows()[5]!).getByText('−2.7%')).toBeTruthy()
    expect(screen.queryByText('99,999')).toBeNull()
  })

  it('a Traveler is shown with its name and its element', async () => {
    findBestTeams.mockResolvedValue(
      outcome({
        rows: [row({ members: ['HuTao', 'Yelan', 'Xingqiu', 'TravelerGeo'] })],
      })
    )
    await open()
    await search()
    expect(rows()[0]!.textContent).toContain('Lumine · Geo')
    // (where the element is an icon, its text stays for screen readers)
    expect(within(rows()[0]!).getByTestId('element-icon')).toBeTruthy()
  })

  it('gives no gap to the first for a row ranked last for its Energy Recharge', async () => {
    const short = { ...third(), dps: 90000, erShort: ['Yelan' as const] }
    findBestTeams.mockResolvedValue(outcome({ rows: [row(), second(), short] }))
    const view = await open()
    await search()
    expect(within(rows()[1]!).getByText('−2.7%')).toBeTruthy()
    expect(within(rows()[2]!).queryByText(/%$/)).toBeNull()
    view.unmount()
    // (all short: they rank by DPS again)
    findBestTeams.mockResolvedValue(
      outcome({
        rows: [row(), second()].map((r) => ({ ...r, erShort: ['Yelan'] })),
      })
    )
    await open()
    await search()
    expect(within(rows()[1]!).getByText('−2.7%')).toBeTruthy()
  })

  it('names who is short of Energy Recharge', async () => {
    findBestTeams.mockResolvedValue(
      outcome({ rows: [row({ erShort: ['Yelan'] })] })
    )
    await open()
    await search()
    expect(
      within(rows()[0]!).getByText('Yelan is below the Energy Recharge needed')
    ).toBeTruthy()
    // (how much, without opening the details)
    expect(
      within(rows()[0]!).getByText('ER 164.0% (180.0% needed)')
    ).toBeTruthy()
  })

  it('says when Team optimize would show less, when others were close, and whose effects are used', async () => {
    findBestTeams.mockResolvedValue(
      outcome({
        rows: [
          row({
            overCap: ['HuTao'],
            sources: {
              ...row().sources,
              Yelan: { kind: 'own', from: 'equipped', team: '<b>Abyss</b>' },
            },
          }),
          second(),
        ],
        close: 4,
      })
    )
    await open()
    await search()
    expect(within(rows()[0]!).getByText(/at most 400 attacks/)).toBeTruthy()
    expect(within(rows()[1]!).queryByText(/at most 400 attacks/)).toBeNull()
    expect(
      screen.getByText(/^4 more teams were close to fifth place/)
    ).toBeTruthy()
    fireEvent.click(within(rows()[0]!).getByRole('button', { name: 'Details' }))
    expect(
      await screen.findByText('Effects saved in the team <b>Abyss</b>')
    ).toBeTruthy()
  })

  it('details: an own member’s real gear, a TC one’s build, Energy Recharge, the source’s link', async () => {
    await open()
    await search()
    fireEvent.click(within(rows()[0]!).getByRole('button', { name: 'Details' }))
    const member = (name: string) =>
      within(within(rows()[0]!).getByRole('group', { name }))
    expect(await within(rows()[0]!).findByRole('link')).toBeTruthy()
    const hutao = member('Hu Tao')
    expect(hutao.getByText(/StaffOfHoma/)).toBeTruthy()
    expect(hutao.queryByText(/BlackTassel/)).toBeNull()
    expect(hutao.getByText(/GladiatorsFinale/).textContent).toMatch(/5/)
    expect(hutao.queryByText(/DEF/)).toBeNull()
    // (the constellation each was played at)
    expect(hutao.getByText('C1')).toBeTruthy()
    const zhongli = member('Zhongli')
    expect(zhongli.getByText('C2')).toBeTruthy()
    expect(zhongli.getByText(/FavoniusLance/).textContent).toMatch(/R3/)
    expect(zhongli.getByText(/TenacityOfTheMillelith/).textContent).toMatch(/4/)
    expect(member('Yelan').getByText('ER 164.0% (180.0% needed)')).toBeTruthy()
    const link = within(rows()[0]!).getByRole('link')
    expect(link.getAttribute('href')).toBe('https://db.kqm.gg/db/abcdef')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    expect(link.textContent).toContain('KQM database · someone')
  })

  it('links a rotation of Prydwen to its page', async () => {
    const url = 'https://www.prydwen.gg/genshin-impact/characters/hu-tao'
    findBestTeams.mockResolvedValue(
      outcome({
        rows: [
          row({
            rotation: {
              text: TEXT,
              opener: '',
              kind: 'library',
              source: { name: 'Prydwen', url, author: '' },
            },
          }),
        ],
      })
    )
    await open()
    await search()
    fireEvent.click(button('Details'))
    const link = await within(rows()[0]!).findByRole('link')
    expect(link.getAttribute('href')).toBe(url)
    expect(link.textContent).toBe('Prydwen')
  })

  it.each([
    'http://db.kqm.gg/db/a',
    'https://www.prydwen.gg.evil.example/a',
    'https://db.kqm.gg.evil.example/db/a',
    'https://db.kqm.gg@evil.example/db/a',
    'javascript:alert(1)',
    'not a url',
  ])('never links %s', async (url) => {
    findBestTeams.mockResolvedValue(
      outcome({
        rows: [
          row({
            rotation: {
              text: TEXT,
              opener: '',
              kind: 'library',
              source: { name: 'KQM database', url, author: '' },
            },
          }),
        ],
      })
    )
    await open()
    await search()
    fireEvent.click(button('Details'))
    // (an empty author: the source's name alone)
    expect(await screen.findByText('KQM database')).toBeTruthy()
    expect(within(rows()[0]!).queryByRole('link')).toBeNull()
  })

  it('an adapted row’s details show no source link and say what it is adapted from', async () => {
    findBestTeams.mockResolvedValue(
      outcome({
        rows: [
          row(),
          second(),
          {
            ...third(),
            rotation: {
              ...third().rotation,
              source: { name: 'x', url: 'https://db.kqm.gg/db/abcdef' },
            },
          },
        ],
      })
    )
    await open()
    await search()
    fireEvent.click(within(rows()[2]!).getByRole('button', { name: 'Details' }))
    expect(
      await within(rows()[2]!).findByText(
        "Adapted from the team Hu Tao, Yelan, Xingqiu, Zhongli: the companions' actions are replaced"
      )
    ).toBeTruthy()
    expect(within(rows()[2]!).queryByRole('link')).toBeNull()
  })

  it('says at which constellations the rotation was written', async () => {
    findBestTeams.mockResolvedValue(
      outcome({
        rows: [
          row({
            rotation: { ...row().rotation, writtenAt: { Xingqiu: 6 } },
          }),
        ],
      })
    )
    await open()
    await search()
    fireEvent.click(button('Details'))
    expect(
      await screen.findByText(
        'Written at Xingqiu C6, checked at the constellations used'
      )
    ).toBeTruthy()
  })

  it('changing the roll choice after a search marks the results to recalculate', async () => {
    await open()
    await search()
    expect(screen.queryByText('Recalculate')).toBeNull()
    await choose('Good')
    expect(screen.getByText('Recalculate')).toBeTruthy()
    expect(rows()).toHaveLength(3)
    await choose('Same as the main')
    expect(screen.queryByText('Recalculate')).toBeNull()
  })

  it('changing the main, the characters or a lock marks them too', async () => {
    await open()
    await search()
    // (the characters fold away once a search starts)
    fireEvent.click(button(/^Characters to consider/))
    const lock = await screen.findByRole('button', {
      name: 'Always in the team: Yelan',
    })
    fireEvent.click(lock)
    expect(screen.getByText('Recalculate')).toBeTruthy()
    fireEvent.click(lock)
    expect(screen.queryByText('Recalculate')).toBeNull()
    const furina = await screen.findByRole('button', { name: /^Furina, / })
    fireEvent.click(furina)
    expect(screen.getByText('Recalculate')).toBeTruthy()
    fireEvent.click(furina)
    expect(screen.queryByText('Recalculate')).toBeNull()
    fireEvent.click(button(/^On field/))
    fireEvent.click(button('pick Yelan'))
    expect(screen.getByText('Recalculate')).toBeTruthy()
    await waitFor(() => expect(searchMainRolls).toHaveBeenCalledTimes(2))
  })

  it('explains fewer than five teams, and the time running out', async () => {
    findBestTeams.mockResolvedValue(
      outcome({
        rows: [row()],
        budgetCut: true,
        left: {
          noRotation: 4,
          conflicts: 2,
          failed: 1,
          noWeapon: 3,
          noPieces: 2,
          notTried: 5000,
          outOfTime: 9,
        },
      })
    )
    await open()
    await search()
    expect(
      screen.getByText(
        'Only 1 valid teams: 4 with no rotation, 2 sharing pieces, 1 not calculated, 3 with no usable weapon, 2 without enough free pieces'
      )
    ).toBeTruthy()
    expect(screen.getByText('Out of time: 9 teams not tried')).toBeTruthy()
  })

  it('teams left out by their score are not out of time', async () => {
    findBestTeams.mockResolvedValue(
      outcome({
        budgetCut: true,
        left: {
          ...outcome().left,
          notTried: 5000,
          outOfTime: 0,
        },
      })
    )
    await open()
    await search()
    expect(screen.queryByText(/^Out of time/)).toBeNull()
  })

  it('says when no team is valid', async () => {
    findBestTeams.mockResolvedValue(outcome({ rows: [], tried: 0 }))
    await open()
    fireEvent.click(button('Search'))
    expect(
      await screen.findByText('No valid team with these characters')
    ).toBeTruthy()
    expect(
      screen
        .getAllByRole('status')
        .some((s) => /No valid team/.test(s.textContent!))
    ).toBe(true)
  })

  it('Save shows only when it can save, and hands the row over once', async () => {
    const first = await open()
    await search()
    expect(screen.queryByRole('button', { name: /Save as/ })).toBeNull()
    first.unmount()
    const onSave = vi.fn(() => Promise.resolve())
    await open({ onSave })
    await search()
    const save = within(rows()[1]!).getByRole('button', {
      name: 'Save as a new team',
    }) as HTMLButtonElement
    fireEvent.click(save)
    fireEvent.click(save)
    await waitFor(() => expect(save.disabled).toBe(true))
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave.mock.calls[0]).toEqual([
      expect.objectContaining({ dps: 81927 }),
    ])
  })

  it('a save that fails says so and can be tried again', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    const onSave = vi.fn(() => Promise.reject(new Error('full')))
    await open({ onSave })
    await search()
    const save = within(rows()[0]!).getByRole('button', {
      name: 'Save as a new team',
    }) as HTMLButtonElement
    fireEvent.click(save)
    expect(await screen.findByText('Team not saved. Try again.')).toBeTruthy()
    expect(save.disabled).toBe(false)
  })
})

describe('while it runs', () => {
  it('shows what it is doing, and only the full runs found so far', async () => {
    const held = heldSearch()
    await open()
    fireEvent.click(button('Search'))
    expect(await screen.findByText('Choosing the teams to try')).toBeTruthy()
    await waitFor(() => expect(findBestTeams).toHaveBeenCalled())
    act(() =>
      held.args().onProgress!({
        stage: 'estimate',
        done: 12,
        total: 40,
        members: libraryTeam,
        rows: [row({ stage: 'estimate' })],
      })
    )
    expect(screen.getByText('Estimating 12 of 40')).toBeTruthy()
    expect(within(results()).queryAllByRole('listitem')).toHaveLength(0)
    act(() =>
      held.args().onProgress!({
        stage: 'full',
        done: 1,
        total: 10,
        members: libraryTeam,
        rows: [row(), row({ stage: 'estimate', dps: 90000 })],
      })
    )
    expect(screen.getByText('Full calculation 1 of 10')).toBeTruthy()
    expect(rows()).toHaveLength(1)
    // (what the running search was given cannot change under it)
    expect(button(/^On field/).disabled).toBe(true)
    await held.end(outcome())
    expect(rows()).toHaveLength(3)
  })

  it('Stop keeps the rows found', async () => {
    const held = heldSearch()
    await open()
    fireEvent.click(button('Search'))
    await waitFor(() => expect(findBestTeams).toHaveBeenCalled())
    const found = [row(), second()]
    act(() =>
      held.args().onProgress!({ stage: 'full', done: 2, total: 9, rows: found })
    )
    expect(held.args().isCancelled!()).toBe(false)
    fireEvent.click(button('Stop'))
    expect(held.args().isCancelled!()).toBe(true)
    expect(rows()).toHaveLength(2)
    await held.end(
      outcome({ rows: found, interrupted: true, tried: 14, close: 12 })
    )
    expect(rows()).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()
    expect(screen.getByText('The best of the 14 teams tried')).toBeTruthy()
    expect(screen.queryByText(/^Only/)).toBeNull()
    // (every estimate counts as close while there are not five full rows)
    expect(screen.queryByText(/close to fifth place/)).toBeNull()
  })

  it('Stop before the first full run says so, not that no team is valid', async () => {
    const held = heldSearch()
    await open()
    fireEvent.click(button('Search'))
    await waitFor(() => expect(findBestTeams).toHaveBeenCalled())
    fireEvent.click(button('Stop'))
    await held.end(
      outcome({ rows: [row({ stage: 'estimate' })], interrupted: true })
    )
    expect(
      screen.getByText('Stopped before the first full calculation')
    ).toBeTruthy()
    expect(screen.queryByText(/No valid team/)).toBeNull()
    expect(within(results()).queryAllByRole('listitem')).toHaveLength(0)
  })

  it('a failed search says so and can be tried again', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    findBestTeams.mockRejectedValueOnce(new Error('broken'))
    await open()
    fireEvent.click(button('Search'))
    expect(
      await screen.findByText('The search failed. Try again.')
    ).toBeTruthy()
    await search()
    expect(rows()).toHaveLength(3)
    expect(screen.queryByText('The search failed. Try again.')).toBeNull()
  })

  it('after Stop too, though the dialog takes the focus of the button switched off', async () => {
    await open()
    const held = heldSearch()
    fireEvent.click(button('Search'))
    await waitFor(() => expect(findBestTeams).toHaveBeenCalled())
    await waitFor(() => expect(document.activeElement).toBe(button('Stop')))
    fireEvent.click(button('Stop'))
    // (as the browser and MUI's focus trap do while the last run ends)
    const trap = screen
      .getByRole('dialog')
      .closest<HTMLElement>('[tabindex="-1"]')!
    act(() => trap.focus())
    expect(document.activeElement).toBe(trap)
    await held.end(outcome())
    expect(
      within(document.activeElement as HTMLElement).queryByText('Top 5')
    ).toBeTruthy()
    expect(document.activeElement!.contains(button('Search'))).toBe(false)
  })

  it('after a failure the focus is on Search, after a result on the results', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    findBestTeams.mockRejectedValueOnce(new Error('broken'))
    await open()
    button('Search').focus()
    fireEvent.click(button('Search'))
    await screen.findByText('The search failed. Try again.')
    expect(document.activeElement).toBe(button('Search'))
    await search()
    await waitFor(() =>
      expect(document.activeElement!.contains(results())).toBe(true)
    )
    expect(document.activeElement!.getAttribute('role')).not.toBe('dialog')
  })

  it('tells a screen reader the stages, not each count', async () => {
    const held = heldSearch()
    await open()
    const said = () =>
      screen
        .getAllByRole('status')
        .map((s) => s.textContent)
        .join('')
    expect(said()).toBe('')
    fireEvent.click(button('Search'))
    expect(said()).toBe('Search started')
    await waitFor(() => expect(findBestTeams).toHaveBeenCalled())
    const at = (stage: 'estimate' | 'full', done: number) =>
      act(() => held.args().onProgress!({ stage, done, total: 40, rows: [] }))
    at('estimate', 1)
    expect(said()).toBe('Estimating the teams')
    at('estimate', 2)
    expect(said()).toBe('Estimating the teams')
    at('full', 1)
    expect(said()).toBe('Calculating the best in full')
    await held.end(outcome())
    expect(said()).toBe('The best of the 37 teams tried')
  })

  it('the folded characters cannot be opened while it runs', async () => {
    const held = heldSearch()
    await open()
    fireEvent.click(button('Search'))
    expect(button(/^Characters to consider/).disabled).toBe(true)
    await waitFor(() => expect(findBestTeams).toHaveBeenCalled())
    await held.end(outcome())
    expect(button(/^Characters to consider/).disabled).toBe(false)
  })

  it('warnings take one short line while it runs, their full text in the details and at the end', async () => {
    const held = heldSearch()
    await open()
    fireEvent.click(button('Search'))
    await waitFor(() => expect(findBestTeams).toHaveBeenCalled())
    const found = [row({ erShort: ['Yelan'], overCap: ['HuTao'] })]
    act(() =>
      held.args().onProgress!({ stage: 'full', done: 1, total: 9, rows: found })
    )
    const first = within(rows()[0]!)
    expect(first.getByText('Warnings: 2')).toBeTruthy()
    expect(first.queryByText(/below the Energy Recharge/)).toBeNull()
    fireEvent.click(first.getByRole('button', { name: 'Details' }))
    expect(await first.findByText(/below the Energy Recharge/)).toBeTruthy()
    expect(first.getByText(/at most 400 attacks/)).toBeTruthy()
    await held.end(outcome({ rows: found }))
    expect(screen.queryByText('Warnings: 2')).toBeNull()
    // (in the row, not twice)
    expect(screen.getAllByText(/below the Energy Recharge/)).toHaveLength(1)
  })

  it('a search stopped while it waits its turn never starts', async () => {
    await open()
    let free!: (v: unknown) => void
    searchMainRolls.mockImplementationOnce(
      () => new Promise((resolve) => (free = resolve))
    )
    fireEvent.click(button(/^On field/))
    fireEvent.click(button('pick Yelan'))
    await waitFor(() => expect(searchMainRolls).toHaveBeenCalledTimes(2))
    fireEvent.click(button(/^On field/))
    fireEvent.click(button('pick Hu Tao'))
    fireEvent.click(button('Search'))
    fireEvent.click(await screen.findByRole('button', { name: 'Stop' }))
    // (it has taken its place in the queue)
    await act(() => new Promise((r) => setTimeout(r, 100)))
    await act(async () => free(undefined))
    expect(
      await screen.findByText('Stopped before the first full calculation')
    ).toBeTruthy()
    expect(findBestTeams).not.toHaveBeenCalled()
  })

  it('closing cancels it, and nothing is set afterwards', async () => {
    const errors = vi.spyOn(console, 'error')
    const held = heldSearch()
    const view = await open()
    fireEvent.click(button('Search'))
    await waitFor(() => expect(findBestTeams).toHaveBeenCalled())
    fireEvent.click(button('Close'))
    expect(onClose).toHaveBeenCalledTimes(1)
    view.rerender(<Dialog open={false} />)
    expect(held.args().isCancelled!()).toBe(true)
    held.args().onProgress!({ stage: 'full', done: 1, total: 9, rows: [row()] })
    await held.end(outcome())
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(errors).not.toHaveBeenCalled()
  })
})
