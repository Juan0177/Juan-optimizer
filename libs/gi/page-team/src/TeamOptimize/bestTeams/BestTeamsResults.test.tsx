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
  outcome,
  results,
  row,
  rows,
  search,
  searchMainRolls,
  second,
  third,
} from './dialogTestKit'
import type { BestTeamsOutcome } from './search'
import type { BestTeamRow } from './searchRows'
import { libraryTeam, TEXT } from './testTeams'

describe('the results', () => {
  it('shows three rows with the gap to the first, the sources and the adapted label', async () => {
    await open()
    await search()
    expect(rows()).toHaveLength(3)
    expect(within(rows()[0]!).getByText('84,200')).toBeTruthy()
    expect(within(rows()[0]!).getByText('ready rotation')).toBeTruthy()
    expect(within(rows()[0]!).getByText('TC 14/28')).toBeTruthy()
    expect(within(rows()[0]!).getAllByText('build')).toHaveLength(3)
    expect(within(rows()[0]!).queryByText(/%$/)).toBeNull()
    expect(within(rows()[1]!).getByText('−2.7%')).toBeTruthy()
    expect(within(rows()[2]!).getByText('adapted rotation')).toBeTruthy()
    expect(within(rows()[2]!).queryByText('ready rotation')).toBeNull()
  })

  it('marks the open team’s row and says how many teams were tried', async () => {
    await open()
    await search()
    expect(within(rows()[1]!).getByText('Current team')).toBeTruthy()
    expect(within(rows()[0]!).queryByText('Current team')).toBeNull()
    expect(screen.getByText('The best of the 37 teams tried')).toBeTruthy()
  })

  it('adds the open team under the top 3 with its place, and never an estimate', async () => {
    findBestTeams.mockResolvedValue(
      outcome({
        rows: [
          row(),
          third(),
          row({ dps: 78000, members: ['HuTao', 'Yelan', 'Layla', 'Bennett'] }),
          row({ dps: 77000, members: ['HuTao', 'Yelan', 'Amber', 'Bennett'] }),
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
    expect(rows()).toHaveLength(4)
    expect(within(rows()[3]!).getByText('Current team')).toBeTruthy()
    expect(within(rows()[3]!).getByText('5')).toBeTruthy()
    expect(screen.queryByText('99,999')).toBeNull()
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
          } as Partial<BestTeamRow>),
          second(),
        ],
        close: 4,
      } as Partial<BestTeamsOutcome>)
    )
    await open()
    await search()
    expect(within(rows()[0]!).getByText(/at most 400 attacks/)).toBeTruthy()
    expect(within(rows()[1]!).queryByText(/at most 400 attacks/)).toBeNull()
    expect(
      screen.getByText(/^4 more teams were close to third place/)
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
    const zhongli = member('Zhongli')
    expect(zhongli.getByText(/FavoniusLance/).textContent).toMatch(/R3/)
    expect(zhongli.getByText(/TenacityOfTheMillelith/).textContent).toMatch(/4/)
    expect(member('Yelan').getByText('ER 164.0% (180.0% needed)')).toBeTruthy()
    const link = within(rows()[0]!).getByRole('link')
    expect(link.getAttribute('href')).toBe('https://db.kqm.gg/db/abcdef')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    expect(link.textContent).toContain('KQM database · someone')
  })

  it.each([
    'http://db.kqm.gg/db/a',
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
        'Written at Xingqiu C6, checked at your constellations'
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

  it('explains fewer than three teams, and the time running out', async () => {
    findBestTeams.mockResolvedValue(
      outcome({
        rows: [row()],
        budgetCut: true,
        left: {
          noRotation: 4,
          conflicts: 2,
          failed: 1,
          noWeapon: 3,
          notTried: 9,
        },
      })
    )
    await open()
    await search()
    expect(
      screen.getByText(
        'Only 1 valid teams: 4 with no rotation, 2 sharing pieces, 1 not calculated, 3 with no usable weapon'
      )
    ).toBeTruthy()
    expect(screen.getByText('Out of time: 9 teams not tried')).toBeTruthy()
  })

  it('says when no team is valid', async () => {
    findBestTeams.mockResolvedValue(outcome({ rows: [], tried: 0 }))
    await open()
    fireEvent.click(button('Search'))
    expect(
      await screen.findByText('No valid team with these characters')
    ).toBeTruthy()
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
    await held.end(outcome({ rows: found, interrupted: true, tried: 14 }))
    expect(rows()).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()
    expect(screen.getByText('The best of the 14 teams tried')).toBeTruthy()
    expect(screen.queryByText(/^Only/)).toBeNull()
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
