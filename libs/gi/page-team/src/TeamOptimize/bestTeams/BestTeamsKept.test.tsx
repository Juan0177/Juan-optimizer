// @vitest-environment jsdom
// juanlab: find the best teams, tests of the results kept when the dialog closes (the search itself is mocked)
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  button,
  choose,
  Dialog,
  database,
  findBestTeams,
  heldSearch,
  open,
  openTeamIs,
  outcome,
  row,
  rows,
  search,
  setLanguage,
  teamId,
} from './dialogTestKit'
import { built } from './testRuns'
import { libraryTeam } from './testTeams'

const noResults = () =>
  expect(screen.queryByRole('region', { name: 'Top 3' })).toBeNull()
const stale = () => screen.queryByText('Recalculate')

describe('the results, once the dialog closes', () => {
  it('are there when it opens again, with their choices', async () => {
    const view = await open()
    fireEvent.click(button(/^On field/))
    fireEvent.click(button('pick Yelan'))
    await waitFor(() => expect(button('Search').disabled).toBe(false))
    await choose('Good')
    await search()
    view.unmount()
    render(<Dialog />)
    // (at once, before the main's rolls)
    expect(rows()).toHaveLength(3)
    expect(stale()).toBeNull()
    await waitFor(() => expect(button('Search').disabled).toBe(false))
    expect(button(/^On field/).textContent).toContain('Yelan')
    expect(screen.getByLabelText('TC build rolls').textContent).toBe('Good')
    expect(stale()).toBeNull()
    expect(findBestTeams).toHaveBeenCalledTimes(1)
  })

  it('are marked when a choice was changed since', async () => {
    const view = await open()
    await search()
    await choose('Good')
    view.unmount()
    await open()
    expect(rows()).toHaveLength(3)
    expect(stale()).toBeTruthy()
  })

  const changes: [string, () => void][] = [
    [
      'a build',
      () => {
        const { flower } = database.chars.get('Yelan')!.equippedArtifacts
        database.arts.set(flower, { location: '' })
      },
    ],
    ['a character', () => database.chars.set('Yelan', { constellation: 6 })],
    [
      'the team',
      () =>
        database.teams.set(teamId, (team) => {
          team.loadoutData.pop()
        }),
    ],
    [
      'the frame data',
      () => localStorage.setItem('teamOpt.frameData', '{"HuTao":{}}'),
    ],
  ]
  it.each(changes)('are marked when %s changed since', async (_, change) => {
    const view = await open()
    await search()
    view.unmount()
    change()
    render(<Dialog />)
    expect(rows()).toHaveLength(3)
    expect(stale()).toBeTruthy()
  })

  it('are not marked by what they do not come from', async () => {
    const view = await open()
    await search()
    view.unmount()
    // (the order of a list, when the team was last touched)
    database.displayCharacter.set({ ascending: true })
    database.teams.set(teamId, { lastEdit: 1 })
    render(<Dialog />)
    expect(rows()).toHaveLength(3)
    expect(stale()).toBeNull()
  })

  it('are not marked because one of them was saved as a team', async () => {
    const onSave = vi.fn(async () => {
      database.teams.new({
        name: 'saved',
        loadoutData: libraryTeam.map((key) => ({
          teamCharId: database.teamChars.new(key),
        })),
      } as Parameters<typeof database.teams.new>[0])
    })
    const view = await open({ onSave })
    await search()
    fireEvent.click(
      within(rows()[0]!).getByRole('button', { name: 'Save as a new team' })
    )
    await waitFor(() => expect(onSave).toHaveBeenCalled())
    await waitFor(() => expect(database.teams.keys).toHaveLength(2))
    view.unmount()
    render(<Dialog onSave={onSave} />)
    expect(rows()).toHaveLength(3)
    expect(stale()).toBeNull()
  })

  it('are not those of another team nor of the other tab', async () => {
    const other = database.teams.new({
      loadoutData: libraryTeam.map((key) => ({
        teamCharId: database.teamChars.new(key),
      })),
    } as Parameters<typeof database.teams.new>[0])
    const view = await open()
    await search()
    view.unmount()
    const team = await open({ team: other })
    noResults()
    team.unmount()
    const tab = await open({ kqm: false })
    noResults()
    tab.unmount()
    render(<Dialog />)
    expect(rows()).toHaveLength(3)
  })

  it('a stopped or a failed search is not kept, the finished one before it is', async () => {
    const view = await open()
    await search()
    const held = heldSearch()
    fireEvent.click(button('Search'))
    await waitFor(() => expect(findBestTeams).toHaveBeenCalledTimes(2))
    fireEvent.click(button('Stop'))
    await held.end(outcome({ rows: [], interrupted: true }))
    expect(screen.getByText(/^Stopped before/)).toBeTruthy()
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    findBestTeams.mockRejectedValueOnce(new Error('broken'))
    fireEvent.click(button('Search'))
    await screen.findByText('The search failed. Try again.')
    view.unmount()
    render(<Dialog />)
    expect(rows()).toHaveLength(3)
  })

  it('a search cancelled by closing leaves nothing', async () => {
    const held = heldSearch()
    const view = await open()
    fireEvent.click(button('Search'))
    await waitFor(() => expect(findBestTeams).toHaveBeenCalled())
    view.unmount()
    await held.end(outcome())
    await open()
    noResults()
  })

  it('are not those of another language', async () => {
    const view = await open()
    await search()
    view.unmount()
    setLanguage('it')
    const other = await open()
    noResults()
    other.unmount()
    setLanguage('en')
    render(<Dialog />)
    expect(rows()).toHaveLength(3)
    expect(stale()).toBeNull()
  })
})

describe('the results, once another team was edited', () => {
  const [OLD, NEW] = [1_000_000_000_000, 2_000_000_000_000]
  /** Another team with Bennett, who is owned and not in the open team */
  const otherTeam = (atk: number, lastEdit: number) => {
    const teamCharId = database.teamChars.new('Bennett', {
      bonusStats: { atk },
    } as never)
    const id = database.teams.new({
      name: `Team of ${atk}`,
      lastEdit,
      loadoutData: [{ teamCharId }] as never,
    })
    return { id, teamCharId }
  }
  const bonus = (teamCharId: string, atk: number) =>
    database.teamChars.set(teamCharId, { bonusStats: { atk } } as never)
  type Other = ReturnType<typeof otherTeam>
  const edits: [string, boolean, (used: Other, unused: Other) => void][] = [
    [
      'another loadout is now the one used',
      true,
      (_, unused) => database.teams.set(unused.id, { lastEdit: NEW + 1 }),
    ],
    [
      'the team of the one used is gone',
      true,
      (used) => database.teams.remove(used.id),
    ],
    [
      'the team of the one used is gone, the one used now is the same',
      false,
      (used, unused) => {
        bonus(unused.teamCharId, 2)
        database.teams.remove(used.id)
      },
    ],
    [
      'the one used has other bonus stats',
      true,
      (used) => {
        bonus(used.teamCharId, 9)
        database.teams.set(used.id, { lastEdit: NEW })
      },
    ],
    [
      'the one used stays the one edited last',
      false,
      (used) => database.teams.set(used.id, { lastEdit: NEW + 1 }),
    ],
    [
      'one not used has other bonus stats',
      false,
      (used, unused) => {
        bonus(unused.teamCharId, 9)
        database.teams.set(unused.id, { name: 'renamed', lastEdit: OLD })
        database.teams.set(used.id, { lastEdit: NEW })
      },
    ],
  ]
  it.each(edits)('%s: marked %s', async (_, marked, edit) => {
    built(database, 'Bennett')
    const unused = otherTeam(1, OLD)
    const used = otherTeam(2, NEW)
    const view = await open()
    await search()
    view.unmount()
    edit(used, unused)
    render(<Dialog />)
    expect(rows()).toHaveLength(3)
    expect(!!stale()).toBe(marked)
  })
})

describe('a kept row', () => {
  const details = async () => {
    fireEvent.click(within(rows()[0]!).getByRole('button', { name: 'Details' }))
    await within(rows()[0]!).findByRole('link')
    return (name: string) =>
      within(within(rows()[0]!).getByRole('group', { name }))
  }
  const save = () =>
    within(rows()[0]!).getByRole('button', {
      name: 'Save as a new team',
    }) as HTMLButtonElement
  const why = 'Recalculate before saving: the builds have changed'

  it('of data changed since shows no gear of today’s and cannot be saved', async () => {
    findBestTeams.mockResolvedValue(
      outcome({
        rows: [
          row({
            sources: {
              ...row().sources,
              Yelan: { kind: 'own', from: 'equipped', team: 'Abyss' },
            },
          }),
        ],
      })
    )
    const onSave = vi.fn()
    const view = await open({ onSave })
    await search()
    view.unmount()
    database.chars.set('Yelan', { constellation: 6 })
    render(<Dialog onSave={onSave} />)
    expect(stale()).toBeTruthy()
    const member = await details()
    const huTao = member('Hu Tao')
    expect(huTao.queryByText(/StaffOfHoma/)).toBeNull()
    expect(huTao.queryByText(/GladiatorsFinale/)).toBeNull()
    expect(huTao.queryByText(/ATK/)).toBeNull()
    expect(huTao.queryByText('–')).toBeNull()
    expect(screen.queryByText(/^Effects saved in/)).toBeNull()
    expect(screen.queryAllByTitle('Its real build, unchanged')).toHaveLength(0)
    // (what the search itself made or worked out is still its own)
    expect(member('Zhongli').getByText(/FavoniusLance/)).toBeTruthy()
    expect(member('Yelan').getByText('ER 164.0% (180.0% needed)')).toBeTruthy()
    // (it can still have the focus, and says why it does nothing)
    expect(save().disabled).toBe(false)
    expect(save().getAttribute('aria-disabled')).toBe('true')
    const [reason] = save().getAttribute('aria-describedby')!.split(' ')
    expect(document.getElementById(reason!)!.textContent).toBe(why)
    fireEvent.click(save())
    expect(onSave).not.toHaveBeenCalled()
  })

  it('whose data changes while it is shown is not saved: it reads as stale, not as a failure', async () => {
    const onSave = vi.fn()
    await open({ onSave })
    await search()
    // (as another tab's save does)
    act(() => {
      database.chars.set('Yelan', { constellation: 6 })
    })
    fireEvent.click(save())
    await waitFor(() =>
      expect(save().getAttribute('aria-disabled')).toBe('true')
    )
    const [reason] = save().getAttribute('aria-describedby')!.split(' ')
    expect(document.getElementById(reason!)!.textContent).toBe(why)
    expect(onSave).not.toHaveBeenCalled()
    expect(screen.queryByText('Team not saved. Try again.')).toBeNull()
    expect(stale()).toBeTruthy()
  })

  it('of a stopped search is saved whatever the finished one before it was made from', async () => {
    const onSave = vi.fn(async () => {
      database.chars.getWithInitWeapon('Bennett')
    })
    const view = await open({ onSave })
    await search()
    view.unmount()
    database.chars.set('Yelan', { constellation: 6 })
    const again = await open({ onSave })
    expect(stale()).toBeTruthy()
    findBestTeams.mockResolvedValue(
      outcome({ rows: [row(), row({ dps: 1 })], interrupted: true })
    )
    await search()
    expect(stale()).toBeNull()
    fireEvent.click(save())
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(stale()).toBeNull()
    // (another of its rows, after what the first added)
    const other = within(rows()[1]!).getByRole('button', {
      name: 'Save as a new team',
    })
    await waitFor(() => fireEvent.click(other))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2))
    expect(stale()).toBeNull()
    again.unmount()
    // (the finished one stays out of date)
    render(<Dialog onSave={onSave} />)
    expect(stale()).toBeTruthy()
  })

  it('of a stopped search whose data then changes is not saved', async () => {
    const onSave = vi.fn()
    await open({ onSave })
    findBestTeams.mockResolvedValue(outcome({ interrupted: true }))
    await search()
    act(() => {
      database.chars.set('Yelan', { constellation: 6 })
    })
    fireEvent.click(save())
    await waitFor(() => expect(stale()).toBeTruthy())
    expect(onSave).not.toHaveBeenCalled()
  })

  it('of other choices only shows its gear and can be saved', async () => {
    const onSave = vi.fn()
    const view = await open({ onSave })
    await search()
    await choose('Good')
    view.unmount()
    await open({ onSave })
    expect(stale()).toBeTruthy()
    const member = await details()
    expect(member('Hu Tao').getByText(/StaffOfHoma/)).toBeTruthy()
    expect(screen.queryByText(why)).toBeNull()
    expect(save().getAttribute('aria-disabled')).toBeNull()
    fireEvent.click(save())
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
  })

  it('is the current team only while the open team has its members', async () => {
    findBestTeams.mockResolvedValue(
      outcome({ rows: [row({ current: true }), row({ dps: 1 })] })
    )
    const view = await open()
    await search()
    expect(screen.getByText('Current team')).toBeTruthy()
    view.unmount()
    openTeamIs([...libraryTeam.slice(1), 'Bennett'])
    render(<Dialog />)
    expect(rows()).toHaveLength(2)
    expect(screen.queryByText('Current team')).toBeNull()
  })
})
