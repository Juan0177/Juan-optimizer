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
import type { ReactNode } from 'react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import {
  button,
  choose,
  Dialog,
  database,
  findThreeTeams,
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
import StygianPage from './StygianPage'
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
  Page,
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
    const onSave = makesTeams()
    await openStygian({ onSave })
    fireEvent.click(button('Search'))
    await run.started()
    act(() => {
      database.chars.set('Yelan', { constellation: 6 })
    })
    await run.end(three())
    expect(stale()).toBeTruthy()
    expect(described(saveButton())).toMatch(/^Recalculate before saving/)
    fireEvent.click(saveButton())
    expect(onSave).not.toHaveBeenCalled()
  })

  it('whose data changed after is not saved: it reads as out of date, not as a failure', async () => {
    const onSave = makesTeams()
    await openStygian({ onSave })
    await searchThree()
    act(() => {
      database.chars.set('Yelan', { constellation: 6 })
    })
    fireEvent.click(saveButton())
    await waitFor(() => expect(stale()).toBeTruthy())
    expect(onSave).not.toHaveBeenCalled()
    expect(off(saveButton())).toBe(true)
    expect(screen.queryByText('Teams not saved. Try again.')).toBeNull()
  })
})

describe('Save', () => {
  it('saves once, then offers to open each team', async () => {
    const onSave = makesTeams()
    const onOpenTeam = vi.fn()
    const props = { onSave, onOpenTeam }
    const view = await openStygian(props)
    await searchThree()
    fireEvent.click(saveButton())
    fireEvent.click(saveButton())
    await screen.findByRole('button', { name: 'Saved' })
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ difficulty: 'fearless', tried: 40 })
    )
    const ids = await onSave.mock.results[0]!.value
    fireEvent.click(rowAt(1).getByRole('button', { name: 'Open the team' }))
    expect(onOpenTeam).toHaveBeenLastCalledWith(ids[1])
    // (another page in between)
    view.unmount()
    render(<Page {...props} />)
    fireEvent.click(rowAt(2).getByRole('button', { name: 'Open the team' }))
    expect(onOpenTeam).toHaveBeenLastCalledWith(ids[2])
    expect(off(button('Saved'))).toBe(true)
  })

  it('three teams saved, then three others: those are to be saved', async () => {
    const onSave = makesTeams()
    await openStygian({ onSave, onOpenTeam: () => {} })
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
    expect(onSave).toHaveBeenCalledTimes(2)
  })

  it('once the teams are all gone they can be saved again', async () => {
    const onSave = makesTeams()
    const props = { onSave, onOpenTeam: () => {} }
    const view = await openStygian(props)
    await searchThree()
    fireEvent.click(saveButton())
    await screen.findByRole('button', { name: 'Saved' })
    const ids = await onSave.mock.results[0]!.value
    view.unmount()
    act(() => {
      database.teams.remove(ids[0]!)
    })
    const again = render(<Page {...props} />)
    expect(off(button('Saved'))).toBe(true)
    expect(rowAt(0).queryByRole('button', { name: 'Open the team' })).toBeNull()
    expect(rowAt(1).getByRole('button', { name: 'Open the team' })).toBeTruthy()
    again.unmount()
    act(() => {
      for (const id of ids.slice(1)) database.teams.remove(id)
    })
    render(<Page {...props} />)
    fireEvent.click(saveButton())
    await screen.findByRole('button', { name: 'Saved' })
    expect(onSave).toHaveBeenCalledTimes(2)
  })

  it('a boss with no team: the others are saved, each opens its own', async () => {
    findThreeTeams.mockResolvedValue(
      three({ rows: [trioRow(SHELL, 92), noTeam(BLADE), trioRow(WOLF, 135)] })
    )
    const onOpenTeam = vi.fn()
    const make = () => database.teams.new({ name: 'saved' } as never)
    const ids = [make(), make()]
    const props = { onSave: async () => ids, onOpenTeam }
    const view = await openStygian(props)
    await searchThree()
    fireEvent.click(saveButton('Save the 2 teams'))
    await screen.findByRole('button', { name: 'Saved' })
    view.unmount()
    render(<Page {...props} />)
    fireEvent.click(rowAt(2).getByRole('button', { name: 'Open the team' }))
    expect(onOpenTeam).toHaveBeenLastCalledWith(ids[1])
  })

  it('what it adds leaves “One team”’s results current, and the other way round', async () => {
    const onSave = () => {
      database.chars.getWithInitWeapon('Mona')
      markAdded(database, ['Mona'])
    }
    let dialog = await open()
    await search()
    dialog.unmount()
    const page = await openStygian({ onSave: makesTeams(['Layla']) })
    await searchThree()
    fireEvent.click(saveButton())
    await screen.findByRole('button', { name: 'Saved' })
    expect(database.chars.get('Layla')).toBeTruthy()
    expect(stale()).toBeNull()
    page.unmount()
    dialog = render(<Dialog onSave={onSave} />)
    expect(oneRows()).toHaveLength(3)
    expect(stale()).toBeNull()
    fireEvent.click(
      within(oneRows()[0]!).getByRole('button', { name: 'Save as a new team' })
    )
    await within(oneRows()[0]!).findByText('Saved as a new team')
    expect(database.chars.get('Mona')).toBeTruthy()
    dialog.unmount()
    render(<Page />)
    expect(rows()).toHaveLength(3)
    expect(stale()).toBeNull()
  })

  it('a “One team” row saved while the search goes on is no change to its data', async () => {
    let dialog = await open()
    await search()
    dialog.unmount()
    const run = held()
    const page = await openStygian()
    fireEvent.click(button('Search'))
    await run.started()
    page.unmount()
    dialog = render(
      <Dialog
        onSave={() => {
          database.chars.getWithInitWeapon('Layla')
          markAdded(database, ['Layla'])
        }}
      />
    )
    fireEvent.click(
      within(oneRows()[0]!).getByRole('button', { name: 'Save as a new team' })
    )
    await within(oneRows()[0]!).findByText('Saved as a new team')
    dialog.unmount()
    await run.end(three())
    render(<Page />)
    expect(rows()).toHaveLength(3)
    expect(stale()).toBeNull()
  })
})

describe('the results, once the page is left', () => {
  const reopen = (
    view: Awaited<ReturnType<typeof openStygian>>,
    props: Parameters<typeof Page>[0] = {},
    meanwhile = () => {}
  ) => {
    view.unmount()
    meanwhile()
    render(<Page {...props} />)
  }

  it('are there when it opens again, with their difficulty', async () => {
    findThreeTeams.mockResolvedValue(
      three({ difficulty: 'dire', budgetCut: true })
    )
    const view = await openStygian()
    fireEvent.click(mode('Dire · Lv. 110'))
    await searchThree()
    reopen(view)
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

  it('saved, one opened: the others can be opened', async () => {
    const onSave = makesTeams(['Layla'])
    const onOpenTeam = vi.fn()
    const props = { onSave, onOpenTeam }
    const view = await openStygian(props)
    await searchThree()
    fireEvent.click(saveButton())
    await screen.findByRole('button', { name: 'Saved' })
    const ids = await onSave.mock.results[0]!.value
    fireEvent.click(rowAt(0).getByRole('button', { name: 'Open the team' }))
    expect(onOpenTeam).toHaveBeenLastCalledWith(ids[0])
    view.unmount()
    render(<Page {...props} />)
    fireEvent.click(rowAt(1).getByRole('button', { name: 'Open the team' }))
    expect(onOpenTeam).toHaveBeenLastCalledWith(ids[1])
    await ready()
    expect(stale()).toBeNull()
    expect(off(button('Saved'))).toBe(true)
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('a save that ends once it is closed is known when it opens again', async () => {
    let end!: () => void
    const make = makesTeams()
    const onSave = vi.fn(async () => {
      await new Promise<void>((resolve) => (end = resolve))
      return make()
    })
    const view = await openStygian({ onSave })
    await searchThree()
    fireEvent.click(saveButton())
    await waitFor(() => expect(onSave).toHaveBeenCalled())
    view.unmount()
    await act(async () => end())
    render(<Page onSave={onSave} />)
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
    const onSave = vi.fn(async () => {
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
    const props = { onSave, onOpenTeam: () => {} }
    const view = await openStygian(props)
    await searchThree()
    fireEvent.click(saveButton())
    await waitFor(() => expect(database.chars.get('Layla')).toBeTruthy())
    view.unmount()
    render(<Page {...props} />)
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
    expect(onSave).toHaveBeenCalledTimes(1)
    errors.mockRestore()
  })

  it('data changed by hand during a save that then fails: marked', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    let fail!: (e: Error) => void
    const onSave = vi.fn(
      () => new Promise<string[]>((_, reject) => (fail = reject))
    )
    const view = await openStygian({ onSave })
    await searchThree()
    fireEvent.click(saveButton())
    await waitFor(() => expect(onSave).toHaveBeenCalled())
    view.unmount()
    database.chars.set('Yelan', { constellation: 6 })
    render(<Page onSave={onSave} />)
    await act(async () => fail(new Error('full')))
    expect(stale()).toBeTruthy()
    expect(described(saveButton())).toMatch(/^Recalculate before saving/)
    errors.mockRestore()
  })

  it('a save under way is not made twice by closing and opening again', async () => {
    let end!: () => void
    const make = makesTeams()
    const onSave = vi.fn(async () => {
      await new Promise<void>((resolve) => (end = resolve))
      return make()
    })
    const view = await openStygian({ onSave })
    await searchThree()
    fireEvent.click(saveButton())
    await waitFor(() => expect(onSave).toHaveBeenCalled())
    view.unmount()
    render(<Page onSave={onSave} />)
    fireEvent.click(saveButton())
    await act(async () => end())
    await screen.findByRole('button', { name: 'Saved' })
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('are marked, and not to be saved, when the data changed while it was closed', async () => {
    const onSave = makesTeams()
    const view = await openStygian({ onSave })
    await searchThree()
    reopen(view, { onSave }, () =>
      database.chars.set('Yelan', { constellation: 6 })
    )
    expect(rows()).toHaveLength(3)
    expect(stale()).toBeTruthy()
    expect(described(saveButton())).toMatch(/^Recalculate before saving/)
    fireEvent.click(saveButton())
    expect(onSave).not.toHaveBeenCalled()
  })

  it('are marked as another season’s once it changed', async () => {
    const view = await openStygian()
    await searchThree()
    expect(screen.queryByText("Another season's bosses")).toBeNull()
    view.unmount()
    onDay('2020-01-01')
    render(<Page />)
    expect(rowAt(0).getByText('Chimeric Shellspinner')).toBeTruthy()
    expect(within(bosses()).queryByText('Chimeric Shellspinner')).toBeNull()
    expect(stale()).toBeTruthy()
    expect(within(results()).getByText("Another season's bosses")).toBeTruthy()
  })

  it('those of a stopped search too, saved or not', async () => {
    const onSave = makesTeams(['Layla'])
    const view = await openStygian({ onSave })
    await searchThree()
    findThreeTeams.mockResolvedValue(
      three({ interrupted: true, difficulty: 'dire' })
    )
    fireEvent.click(button('Search'))
    await screen.findByText(/^Stopped: /)
    fireEvent.click(saveButton())
    await screen.findByRole('button', { name: 'Saved' })
    reopen(view, { onSave })
    expect(within(results()).getByText('Dire · Lv. 110')).toBeTruthy()
    expect(screen.getByText(/^Stopped: /)).toBeTruthy()
    expect(off(button('Saved'))).toBe(true)
  })

  it('are not those of another language', async () => {
    const view = await openStygian()
    await searchThree()
    view.unmount()
    setLanguage('it')
    const other = render(<Page />)
    await ready()
    noResults()
    other.unmount()
    setLanguage('en')
    render(<Page />)
    expect(rows()).toHaveLength(3)
  })
})

describe('what the browser remembers', () => {
  it('the on-field characters and the difficulty come back', async () => {
    const view = await openStygian()
    fireEvent.click(mode('Dire · Lv. 110'))
    fireEvent.click(button('Add an on-field character'))
    fireEvent.click(button('pick Furina'))
    view.unmount()
    render(<Page />)
    await ready()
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

  it('a difficulty it does not know, and the mode of before, are none', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({ mode: 'stygian', difficulty: 'menacing' })
    )
    expect(readPrefs()).not.toHaveProperty('mode')
    expect(readPrefs()).not.toHaveProperty('difficulty')
  })
})

describe('on the user’s database', () => {
  const Where = () => <output>{useLocation().pathname}</output>
  const site = (path: string, children: ReactNode) =>
    render(
      <MemoryRouter
        initialEntries={[path]}
        // (the ways of its next version, or it warns of each)
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <ThemeProvider theme={theme}>
          <DatabaseContext.Provider value={{ database } as never}>
            {children}
            <Where />
          </DatabaseContext.Provider>
        </ThemeProvider>
      </MemoryRouter>
    )

  it('saves the three with their names and opens one in Team optimize', async () => {
    const make = makesTeams()
    saveThreeTeams.mockImplementation(make)
    site('/stygian', <StygianPage />)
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
  })

  it('the dialog of the tabs leads to its page', async () => {
    site('/teams/open/kqm', <TheButton teamId={teamId} kqm />)
    fireEvent.click(button('Find the best teams'))
    await screen.findByRole('dialog', {}, { timeout: 20_000 })
    fireEvent.click(button('Stygian Onslaught: three teams'))
    expect(await screen.findByText('/stygian')).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})
