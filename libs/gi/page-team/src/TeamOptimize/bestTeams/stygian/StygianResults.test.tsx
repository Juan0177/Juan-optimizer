// @vitest-environment jsdom
// juanlab: three teams for Stygian Onslaught, tests of its results after the search: out of date, saved, what is remembered

import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { ThemeProvider } from '@mui/material'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import {
  button,
  choose,
  Dialog,
  database,
  findBestTeams,
  findThreeTeams,
  onClose,
  outcome as oneOutcome,
  rows as oneRows,
  open,
  search,
  setLanguage,
  TheButton,
  teamId,
  theme,
} from '../dialogTestKit'
import { markAdded } from '../ownedCharacters'
import { readPrefs } from '../prefs'
import {
  BLADE,
  bosses,
  described,
  held,
  KEY,
  makesTeams,
  mode,
  noResults,
  noTeam,
  off,
  onDay,
  openStygian,
  ready,
  results,
  rowAt,
  rows,
  SHELL,
  saveButton,
  searchThree,
  stale,
  three,
  threeRows,
  toOne,
  toStygian,
  trioRow,
  WOLF,
} from './stygianTestKit'

const { saveThreeTeams } = vi.hoisted(() => ({ saveThreeTeams: vi.fn() }))
vi.mock('./saveThree', () => ({ saveThreeTeams }))

describe('results of another choice', () => {
  it.each<[string, () => void | Promise<void>, () => void | Promise<void>]>([
    [
      'the difficulty',
      () => {
        fireEvent.click(mode('Dire · Lv. 110'))
      },
      () => {
        fireEvent.click(mode('Fearless · Lv. 105'))
      },
    ],
    [
      'an on-field character',
      () => {
        fireEvent.click(button('Remove Yelan'))
      },
      () => {
        fireEvent.click(button('Add an on-field character'))
        fireEvent.click(button('pick Yelan'))
      },
    ],
    [
      'one more on-field character, not among the considered',
      () => {
        fireEvent.click(button('Add an on-field character'))
        fireEvent.click(button('pick Furina'))
      },
      () => {
        fireEvent.click(button('Remove Furina'))
      },
    ],
    ['the rolls', () => choose('Good'), () => choose('Same as the main')],
  ])('%s: they stay, marked, until it is as before', async (_, away, back) => {
    await openStygian()
    await searchThree()
    expect(stale()).toBeNull()
    await away()
    expect(rows()).toHaveLength(3)
    expect(within(results()).getByText('Recalculate')).toBeTruthy()
    await back()
    expect(stale()).toBeNull()
  })

  it('a new search replaces them', async () => {
    await openStygian()
    await searchThree()
    fireEvent.click(mode('Dire · Lv. 110'))
    const run = held()
    fireEvent.click(button('Search'))
    // (they go as it starts)
    expect(within(results()).queryByText('1:32')).toBeNull()
    expect(stale()).toBeNull()
    await run.started()
    await run.end(three({ difficulty: 'dire' }))
    expect(within(results()).getByText('1:32')).toBeTruthy()
    await waitFor(() => expect(stale()).toBeNull())
    expect(findThreeTeams).toHaveBeenCalledTimes(2)
  })

  it('made from data changed during the search: marked, not to be saved', async () => {
    const run = held()
    const onSaveThree = makesTeams()
    await openStygian({ onSaveThree })
    fireEvent.click(button('Search'))
    await run.started()
    act(() => {
      database.chars.set('Yelan', { constellation: 6 })
    })
    await run.end(three())
    expect(stale()).toBeTruthy()
    expect(described(saveButton())).toMatch(/^Recalculate before saving/)
    fireEvent.click(saveButton())
    expect(onSaveThree).not.toHaveBeenCalled()
  })

  it('whose data changed after is not saved: it reads as out of date, not as a failure', async () => {
    const onSaveThree = makesTeams()
    await openStygian({ onSaveThree })
    await searchThree()
    act(() => {
      database.chars.set('Yelan', { constellation: 6 })
    })
    fireEvent.click(saveButton())
    await waitFor(() => expect(stale()).toBeTruthy())
    expect(onSaveThree).not.toHaveBeenCalled()
    expect(off(saveButton())).toBe(true)
    expect(screen.queryByText('Teams not saved. Try again.')).toBeNull()
  })
})

describe('Save', () => {
  it('saves once, then offers to open each team', async () => {
    const onSaveThree = makesTeams()
    const onOpenTeam = vi.fn()
    await openStygian({ onSaveThree, onOpenTeam })
    await searchThree()
    fireEvent.click(saveButton())
    fireEvent.click(saveButton())
    await screen.findByRole('button', { name: 'Saved' })
    expect(onSaveThree).toHaveBeenCalledTimes(1)
    expect(onSaveThree).toHaveBeenCalledWith(
      expect.objectContaining({ difficulty: 'fearless', tried: 40 })
    )
    const ids = await onSaveThree.mock.results[0]!.value
    fireEvent.click(rowAt(1).getByRole('button', { name: 'Open the team' }))
    expect(onOpenTeam).toHaveBeenLastCalledWith(ids[1])
    // (the other mode in between)
    toOne()
    toStygian()
    fireEvent.click(rowAt(2).getByRole('button', { name: 'Open the team' }))
    expect(onOpenTeam).toHaveBeenLastCalledWith(ids[2])
    expect(off(button('Saved'))).toBe(true)
  })

  it('three teams saved, then three others: those are to be saved', async () => {
    const onSaveThree = makesTeams()
    await openStygian({ onSaveThree, onOpenTeam: () => {} })
    await searchThree()
    fireEvent.click(saveButton())
    await screen.findByRole('button', { name: 'Saved' })
    const run = held()
    fireEvent.click(button('Search'))
    await run.started()
    act(() =>
      run.args().onProgress!({
        stage: 'full',
        done: 1,
        total: 3,
        rows: threeRows(),
      })
    )
    expect(screen.queryByRole('button', { name: 'Saved' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Open the team' })).toBeNull()
    await run.end(three())
    expect(off(saveButton())).toBe(false)
    expect(screen.queryByRole('button', { name: 'Open the team' })).toBeNull()
    fireEvent.click(saveButton())
    await screen.findByRole('button', { name: 'Saved' })
    expect(onSaveThree).toHaveBeenCalledTimes(2)
  })

  it('a save under way is not made twice by going to the other mode and back', async () => {
    let end!: (ids: string[]) => void
    const onSaveThree = vi.fn(
      () => new Promise<string[]>((resolve) => (end = resolve))
    )
    await openStygian({ onSaveThree })
    await searchThree()
    fireEvent.click(saveButton())
    await waitFor(() => expect(onSaveThree).toHaveBeenCalled())
    toOne()
    toStygian()
    fireEvent.click(saveButton())
    await act(async () => end(['a', 'b', 'c']))
    expect(onSaveThree).toHaveBeenCalledTimes(1)
  })

  it('once the teams are all gone they can be saved again', async () => {
    const onSaveThree = makesTeams()
    await openStygian({ onSaveThree, onOpenTeam: () => {} })
    await searchThree()
    fireEvent.click(saveButton())
    await screen.findByRole('button', { name: 'Saved' })
    const ids = await onSaveThree.mock.results[0]!.value
    toOne()
    act(() => {
      database.teams.remove(ids[0]!)
    })
    toStygian()
    expect(off(button('Saved'))).toBe(true)
    expect(rowAt(0).queryByRole('button', { name: 'Open the team' })).toBeNull()
    expect(rowAt(1).getByRole('button', { name: 'Open the team' })).toBeTruthy()
    toOne()
    act(() => {
      for (const id of ids.slice(1)) database.teams.remove(id)
    })
    toStygian()
    fireEvent.click(saveButton())
    await screen.findByRole('button', { name: 'Saved' })
    expect(onSaveThree).toHaveBeenCalledTimes(2)
  })

  it('a boss with no team: the others are saved, each opens its own', async () => {
    findThreeTeams.mockResolvedValue(
      three({ rows: [trioRow(SHELL, 92), noTeam(BLADE), trioRow(WOLF, 135)] })
    )
    const onOpenTeam = vi.fn()
    const make = () => database.teams.new({ name: 'saved' } as never)
    const ids = [make(), make()]
    await openStygian({ onSaveThree: async () => ids, onOpenTeam })
    await searchThree()
    fireEvent.click(saveButton('Save the 2 teams'))
    await screen.findByRole('button', { name: 'Saved' })
    toOne()
    toStygian()
    fireEvent.click(rowAt(2).getByRole('button', { name: 'Open the team' }))
    expect(onOpenTeam).toHaveBeenLastCalledWith(ids[1])
  })

  it('what it adds leaves both modes’ results current', async () => {
    const onSaveThree = makesTeams(['Layla'])
    const view = await open({ onSave: () => {}, onSaveThree })
    await search()
    toStygian()
    await ready()
    await searchThree()
    fireEvent.click(saveButton())
    await screen.findByRole('button', { name: 'Saved' })
    expect(database.chars.get('Layla')).toBeTruthy()
    expect(stale()).toBeNull()
    toOne()
    fireEvent.click(
      within(oneRows()[0]!).getByRole('button', { name: 'Save as a new team' })
    )
    await within(oneRows()[0]!).findByText('Saved as a new team')
    expect(stale()).toBeNull()
    view.unmount()
    // (the kept one too)
    render(<Dialog />)
    toOne()
    expect(oneRows()).toHaveLength(3)
    expect(stale()).toBeNull()
  })

  it('what it adds leaves a stopped “One team” search’s results current, and the finished ones before it', async () => {
    const view = await open({
      onSave: () => {},
      onSaveThree: makesTeams(['Layla']),
    })
    await search()
    const all = oneOutcome()
    findBestTeams.mockResolvedValue({
      ...all,
      rows: all.rows.slice(0, 2),
      interrupted: true,
    })
    fireEvent.click(button('Search'))
    await waitFor(() => expect(oneRows()).toHaveLength(2))
    toStygian()
    await ready()
    await searchThree()
    fireEvent.click(saveButton())
    await screen.findByRole('button', { name: 'Saved' })
    toOne()
    expect(oneRows()).toHaveLength(2)
    fireEvent.click(
      within(oneRows()[0]!).getByRole('button', { name: 'Save as a new team' })
    )
    await within(oneRows()[0]!).findByText('Saved as a new team')
    expect(stale()).toBeNull()
    view.unmount()
    render(<Dialog />)
    toOne()
    expect(oneRows()).toHaveLength(3)
    expect(stale()).toBeNull()
  })

  it('nor does what “One team” saves make these out of date', async () => {
    const onSaveThree = makesTeams()
    await open({
      onSave: () => {
        database.chars.getWithInitWeapon('Layla')
        markAdded(database, ['Layla'])
      },
      onSaveThree,
    })
    await search()
    toStygian()
    await ready()
    await searchThree()
    toOne()
    fireEvent.click(
      within(oneRows()[0]!).getByRole('button', { name: 'Save as a new team' })
    )
    await within(oneRows()[0]!).findByText('Saved as a new team')
    toStygian()
    fireEvent.click(saveButton())
    await screen.findByRole('button', { name: 'Saved' })
    expect(onSaveThree).toHaveBeenCalledTimes(1)
  })
})

describe('the results, once the dialog closes', () => {
  /** Closes it as Escape does, then opens it again */
  const reopen = async (
    view: Awaited<ReturnType<typeof openStygian>>,
    props: Parameters<typeof Dialog>[0] = {},
    meanwhile = () => {}
  ) => {
    onClose.mockImplementationOnce(() =>
      view.rerender(<Dialog {...props} open={false} />)
    )
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    meanwhile()
    view.rerender(<Dialog {...props} />)
    await screen.findByRole('dialog')
  }

  it('are there when it opens again, with their difficulty', async () => {
    findThreeTeams.mockResolvedValue(
      three({ difficulty: 'dire', budgetCut: true })
    )
    const view = await openStygian()
    fireEvent.click(mode('Dire · Lv. 110'))
    await searchThree()
    await reopen(view)
    expect(rows()).toHaveLength(3)
    expect(within(results()).getByText('Dire · Lv. 110')).toBeTruthy()
    expect(screen.getByText('5:35')).toBeTruthy()
    expect(screen.getByText('Teams tried in the time planned: 40')).toBeTruthy()
    expect(stale()).toBeNull()
    await ready()
    expect(stale()).toBeNull()
    fireEvent.click(mode('Fearless · Lv. 105'))
    expect(stale()).toBeTruthy()
    // (still those of the difficulty they were made for)
    expect(within(results()).getByText('Dire · Lv. 110')).toBeTruthy()
    expect(findThreeTeams).toHaveBeenCalledTimes(1)
  })

  it('saved, one opened: the others can be opened, from the opened team too', async () => {
    const onSaveThree = makesTeams(['Layla'])
    const onOpenTeam = vi.fn()
    const props = { onSaveThree, onOpenTeam }
    const view = await openStygian(props)
    await searchThree()
    fireEvent.click(saveButton())
    await screen.findByRole('button', { name: 'Saved' })
    const ids = await onSaveThree.mock.results[0]!.value
    fireEvent.click(rowAt(0).getByRole('button', { name: 'Open the team' }))
    expect(onOpenTeam).toHaveBeenLastCalledWith(ids[0])
    view.unmount()
    render(<Dialog {...props} team={ids[0]} kqm={false} />)
    fireEvent.click(rowAt(1).getByRole('button', { name: 'Open the team' }))
    expect(onOpenTeam).toHaveBeenLastCalledWith(ids[1])
    await ready()
    expect(stale()).toBeNull()
    expect(off(button('Saved'))).toBe(true)
    expect(onSaveThree).toHaveBeenCalledTimes(1)
  })

  it('a save that ends once it is closed is known when it opens again', async () => {
    let end!: () => void
    const make = makesTeams()
    const onSaveThree = vi.fn(async () => {
      await new Promise<void>((resolve) => (end = resolve))
      return make()
    })
    const view = await openStygian({ onSaveThree })
    await searchThree()
    fireEvent.click(saveButton())
    await waitFor(() => expect(onSaveThree).toHaveBeenCalled())
    view.unmount()
    await act(async () => end())
    render(<Dialog onSaveThree={onSaveThree} />)
    expect(off(button('Saved'))).toBe(true)
    expect(stale()).toBeNull()
  })

  it.each([
    'ends',
    'fails',
  ])('a save that wrote some when it opened again and then %s: not out of date', async (how) => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    let end!: () => void
    let fail!: (e: Error) => void
    const make = makesTeams()
    const onSaveThree = vi.fn(async () => {
      database.chars.getWithInitWeapon('Layla')
      markAdded(database, ['Layla'])
      try {
        await new Promise<void>((resolve, reject) => {
          end = resolve
          fail = reject
        })
      } catch (e) {
        // (as `saveThreeTeams` undoes what it wrote)
        for (const key of ['Layla'] as const) {
          const { equippedWeapon } = database.chars.get(key)!
          database.chars.remove(key)
          database.weapons.remove(equippedWeapon)
        }
        throw e
      }
      return make()
    })
    const props = { onSaveThree, onOpenTeam: () => {} }
    const view = await openStygian(props)
    await searchThree()
    fireEvent.click(saveButton())
    await waitFor(() => expect(database.chars.get('Layla')).toBeTruthy())
    view.unmount()
    render(<Dialog {...props} />)
    expect(stale()).toBeNull()
    expect(off(saveButton())).toBe(true)
    if (how === 'ends') {
      await act(async () => end())
      await screen.findByRole('button', { name: 'Saved' })
      expect(
        screen.getAllByRole('button', { name: 'Open the team' })
      ).toHaveLength(3)
      expect(errors).not.toHaveBeenCalled()
    } else {
      await act(async () => fail(new Error('full')))
      expect((await screen.findByRole('alert')).textContent).toBe(
        'Teams not saved. Try again.'
      )
      expect(off(saveButton())).toBe(false)
    }
    expect(stale()).toBeNull()
    expect(onSaveThree).toHaveBeenCalledTimes(1)
    errors.mockRestore()
  })

  it('data changed by hand during a save that then fails: marked', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    let fail!: (e: Error) => void
    const onSaveThree = vi.fn(
      () => new Promise<string[]>((_, reject) => (fail = reject))
    )
    const view = await openStygian({ onSaveThree })
    await searchThree()
    fireEvent.click(saveButton())
    await waitFor(() => expect(onSaveThree).toHaveBeenCalled())
    view.unmount()
    database.chars.set('Yelan', { constellation: 6 })
    render(<Dialog onSaveThree={onSaveThree} />)
    await act(async () => fail(new Error('full')))
    expect(stale()).toBeTruthy()
    expect(described(saveButton())).toMatch(/^Recalculate before saving/)
    errors.mockRestore()
  })

  it('a save under way is not made twice by closing and opening again', async () => {
    let end!: () => void
    const make = makesTeams()
    const onSaveThree = vi.fn(async () => {
      await new Promise<void>((resolve) => (end = resolve))
      return make()
    })
    const view = await openStygian({ onSaveThree })
    await searchThree()
    fireEvent.click(saveButton())
    await waitFor(() => expect(onSaveThree).toHaveBeenCalled())
    view.unmount()
    render(<Dialog onSaveThree={onSaveThree} />)
    fireEvent.click(saveButton())
    await act(async () => end())
    await screen.findByRole('button', { name: 'Saved' })
    expect(onSaveThree).toHaveBeenCalledTimes(1)
  })

  it('are marked, and not to be saved, when the data changed while it was closed', async () => {
    const onSaveThree = makesTeams()
    const view = await openStygian({ onSaveThree })
    await searchThree()
    await reopen(view, { onSaveThree }, () =>
      database.chars.set('Yelan', { constellation: 6 })
    )
    expect(rows()).toHaveLength(3)
    expect(stale()).toBeTruthy()
    expect(described(saveButton())).toMatch(/^Recalculate before saving/)
    fireEvent.click(saveButton())
    expect(onSaveThree).not.toHaveBeenCalled()
  })

  it('are marked as another season’s once it changed', async () => {
    const view = await openStygian()
    await searchThree()
    expect(screen.queryByText("Another season's bosses")).toBeNull()
    view.unmount()
    onDay('2020-01-01')
    render(<Dialog />)
    expect(rowAt(0).getByText('Chimeric Shellspinner')).toBeTruthy()
    expect(within(bosses()).queryByText('Chimeric Shellspinner')).toBeNull()
    expect(stale()).toBeTruthy()
    expect(within(results()).getByText("Another season's bosses")).toBeTruthy()
  })

  it('a stopped search is not kept, the finished one before it is, with what is saved since', async () => {
    const onSaveThree = makesTeams(['Layla'])
    const view = await openStygian({ onSaveThree })
    await searchThree()
    findThreeTeams.mockResolvedValue(
      three({ interrupted: true, difficulty: 'dire' })
    )
    fireEvent.click(button('Search'))
    await screen.findByText(/^Stopped: /)
    fireEvent.click(saveButton())
    await screen.findByRole('button', { name: 'Saved' })
    view.unmount()
    render(<Dialog onSaveThree={onSaveThree} />)
    expect(rows()).toHaveLength(3)
    expect(within(results()).getByText('Fearless · Lv. 105')).toBeTruthy()
    expect(screen.queryByText(/^Stopped: /)).toBeNull()
    expect(stale()).toBeNull()
    // (it was the stopped one's teams that were saved)
    expect(off(saveButton())).toBe(false)
  })

  it('a search cancelled by closing leaves nothing', async () => {
    const run = held()
    const view = await openStygian()
    fireEvent.click(button('Search'))
    await run.started()
    view.unmount()
    await run.end(three())
    render(<Dialog />)
    await ready()
    noResults()
  })

  it('are not those of another language', async () => {
    const view = await openStygian()
    await searchThree()
    view.unmount()
    setLanguage('it')
    const other = render(<Dialog />)
    await ready()
    noResults()
    other.unmount()
    setLanguage('en')
    render(<Dialog />)
    expect(rows()).toHaveLength(3)
  })
})

describe('what the browser remembers', () => {
  it('the mode, the on-field characters and the difficulty come back', async () => {
    const view = await openStygian()
    fireEvent.click(mode('Dire · Lv. 110'))
    fireEvent.click(button('Add an on-field character'))
    fireEvent.click(button('pick Furina'))
    view.unmount()
    render(<Dialog />)
    await ready()
    expect(mode('Stygian Onslaught').getAttribute('aria-checked')).toBe('true')
    expect(mode('Dire · Lv. 110').getAttribute('aria-checked')).toBe('true')
    // (in the order they were chosen in)
    expect(
      screen
        .getAllByRole('button', { name: /^Remove / })
        .map((b) => b.getAttribute('aria-label'))
    ).toEqual([
      'Remove Hu Tao',
      'Remove Yelan',
      'Remove Xingqiu',
      'Remove Furina',
    ])
  })

  it('what the version before this one wrote is still read', () => {
    const before = {
      base: 'all',
      added: [],
      ignored: ['Xingqiu'],
      locked: ['Yelan'],
      roll: { kind: 'custom', rolls: 30 },
      constellations: { Zhongli: 0 },
    }
    localStorage.setItem(KEY, JSON.stringify(before))
    expect(readPrefs()).toStrictEqual(before)
  })

  it.each<[string, unknown, CharacterKey[] | undefined]>([
    ['one that is no more', ['HuTao', 'Nobody', 'Yelan'], ['HuTao', 'Yelan']],
    ['only ones that are no more', ['Nobody', 3], undefined],
    ['none left by the player', [], []],
    ['not a list', 'HuTao', undefined],
    ['one twice', ['Yelan', 'HuTao', 'Yelan'], ['Yelan', 'HuTao']],
    [
      'two Travelers',
      ['TravelerGeo', 'Yelan', 'TravelerAnemo'],
      ['TravelerAnemo', 'Yelan'],
    ],
    [
      'more than six',
      ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli', 'Furina', 'Layla', 'Mona'],
      ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli', 'Furina', 'Layla'],
    ],
  ])('stored on-field characters: %s', (_, mains, read) => {
    localStorage.setItem(KEY, JSON.stringify({ mains }))
    expect(readPrefs().mains).toEqual(read)
  })

  it('a mode or a difficulty it does not know is none', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({ mode: 'abyss', difficulty: 'menacing' })
    )
    expect(readPrefs()).not.toHaveProperty('mode')
    expect(readPrefs()).not.toHaveProperty('difficulty')
  })
})

describe('from the button of the tabs', () => {
  const Where = () => <output>{useLocation().pathname}</output>

  it('saves the three with their names and opens one in Team optimize', async () => {
    const make = makesTeams()
    saveThreeTeams.mockImplementation(make)
    render(
      <MemoryRouter
        initialEntries={['/teams/open/kqm']}
        // (the ways of its next version, or it warns of each)
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <ThemeProvider theme={theme}>
          <DatabaseContext.Provider value={{ database } as never}>
            <TheButton teamId={teamId} kqm />
            <Where />
          </DatabaseContext.Provider>
        </ThemeProvider>
      </MemoryRouter>
    )
    fireEvent.click(button('Find the best teams'))
    await screen.findByRole('dialog', {}, { timeout: 20_000 })
    toStygian()
    await ready()
    await searchThree()
    fireEvent.click(saveButton())
    await screen.findByRole('button', { name: 'Saved' })
    expect(saveThreeTeams).toHaveBeenCalledTimes(1)
    const [db, outcome, options] = saveThreeTeams.mock.calls[0]!
    expect(db).toBe(database)
    expect(options.gender).toBe('F')
    expect(options.nameOf(outcome.rows[1].boss, outcome.rows[1].row)).toBe(
      'Guardian Blade of Drifting Snow: Chasca, Bennett, Furina, Ororon'
    )
    const ids = await make.mock.results[0]!.value
    fireEvent.click(rowAt(0).getByRole('button', { name: 'Open the team' }))
    expect(await screen.findByText(`/teams/${ids[0]}/optimize`)).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})

it('Escape or Close ends the dialog, a click outside not while it runs', async () => {
  const run = held()
  await openStygian()
  fireEvent.click(button('Search'))
  await run.started()
  fireEvent.click(document.querySelector('.MuiBackdrop-root')!)
  expect(onClose).not.toHaveBeenCalled()
  fireEvent.click(button('Close'))
  expect(onClose).toHaveBeenCalledTimes(1)
})
