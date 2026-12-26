// @vitest-environment jsdom
/** The Teams list in the player's own order, in groups and by cost */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { previewEvaluation } from '@genshin-optimizer/engine/optimizers/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import PageTeams from '@genshin-optimizer/gi/page-teams'
import {
  act,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { withMemoryLocalStorage } from '../TeamOptimize/tests/replayTeam'
import { InApp, standInForBrowser } from './openTeam'

// (worked out in a worker, which jsdom does not have)
vi.mock(
  '@genshin-optimizer/engine/optimizers/team',
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    previewEvaluation: vi.fn(),
  })
)
const evaluated = vi.mocked(previewEvaluation)
// (a team's rotation is read on a copy of it first)
configure({ asyncUtilTimeout: 20_000 })

withMemoryLocalStorage()
vi.setConfig({ testTimeout: 60_000 })
beforeAll(standInForBrowser)
beforeEach(() => {
  evaluated.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

async function teamsPage(teams: Record<string, CharacterKey[]>) {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  for (const [name, keys] of Object.entries(teams)) {
    for (const key of keys)
      if (!database.chars.get(key))
        database.chars.set(key, {
          key,
          level: 90,
          ascension: 6,
          talent: { auto: 9, skill: 9, burst: 9 },
          constellation: 0,
        })
    database.teams.new({
      name,
      loadoutData: keys.map((key) => ({
        teamCharId: database.teamChars.new(key),
      })) as LoadoutDatum[],
    })
  }
  database.displayTeam.set({ sortType: 'name' })
  await act(async () => {
    render(
      <InApp database={database}>
        <MemoryRouter initialEntries={['/teams']}>
          <PageTeams />
        </MemoryRouter>
      </InApp>
    )
  })
  const listed = (inside: ParentNode = document) =>
    [...inside.querySelectorAll<HTMLElement>('[data-grid-id]')].map(
      (card) => database.teams.get(card.dataset['gridId']!)!.name
    )
  const press = (name: string | RegExp) =>
    act(async () => {
      fireEvent.click(screen.getByRole('button', { name }))
    })
  const sortBy = async (name: string) => {
    await press(/^Sort by/)
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name }))
    })
  }
  return { database, listed, press, sortBy }
}

it('keeps the teams in the order the player gives them', async () => {
  const { database, listed, sortBy } = await teamsPage({
    One: ['HuTao'],
    Three: ['Xiao'],
    Two: ['Xingqiu'],
  })
  expect(listed()).toEqual(['One', 'Three', 'Two'])
  expect(screen.queryByRole('button', { name: /^Move/ })).toBeNull()

  // it starts as the order the list had, and has no direction
  await sortBy('Your order')
  expect(listed()).toEqual(['One', 'Three', 'Two'])
  expect(screen.queryByRole('button', { name: /scending/ })).toBeNull()

  const handle = (name: string) =>
    screen.getByRole('button', { name: `Move ${name}` })
  await act(async () => handle('Three').focus())
  await act(async () => {
    fireEvent.keyDown(handle('Three'), { key: 'ArrowDown' })
  })
  expect(listed()).toEqual(['One', 'Two', 'Three'])
  expect(document.activeElement).toBe(handle('Three'))
  expect(screen.getByText('Three is now 3 of 3')).toBeTruthy()
  await act(async () => {
    fireEvent.keyDown(handle('Three'), { key: 'Home' })
  })
  expect(listed()).toEqual(['Three', 'One', 'Two'])
  expect(
    database.displayTeam
      .get()
      .teamOrder.map((id) => database.teams.get(id)?.name)
  ).toEqual(['Three', 'One', 'Two'])
})

it('groups the teams by their on-field DPS', async () => {
  const { listed, press } = await teamsPage({
    Bloom: ['HuTao', 'Xingqiu'],
    Empty: [],
    Plunge: ['Xiao'],
    Vape: ['HuTao', 'Yelan'],
  })
  expect(screen.queryAllByRole('region')).toEqual([])
  await press('Group by on-field DPS')
  expect(
    screen
      .getAllByRole('region')
      .map((group) => [
        within(group).getByRole('heading').textContent,
        listed(group),
      ])
  ).toEqual([
    ['Hu Tao', ['Bloom', 'Vape']],
    ['Xiao', ['Plunge']],
    ['No members yet', ['Empty']],
  ])
})

describe('groups folded to their heading', () => {
  const setup = async () => {
    const page = await teamsPage({
      Bloom: ['HuTao', 'Xingqiu'],
      Empty: [],
      Plunge: ['Xiao'],
      Vape: ['HuTao', 'Yelan'],
    })
    await page.press('Group by on-field DPS')
    const heading = (name: string) => screen.queryByRole('button', { name })
    return { ...page, heading }
  }

  it('keeps which ones the player folded', async () => {
    const { database, listed, press, heading } = await setup()
    expect(heading('Hu Tao')?.getAttribute('aria-expanded')).toBe('true')
    await press('Hu Tao')
    expect(heading('Hu Tao')?.getAttribute('aria-expanded')).toBe('false')
    expect(listed()).toEqual(['Plunge', 'Empty'])
    const folded = screen.getByRole('region', { name: 'Hu Tao' })
    expect(within(folded).getByText('2 teams')).toBeTruthy()
    await press('No members yet')
    expect(listed()).toEqual(['Plunge'])
    expect(database.displayTeam.get().closedGroups).toEqual(['HuTao', 'none'])

    // (without groups every team shows)
    await press('Group by on-field DPS')
    expect(listed()).toEqual(['Bloom', 'Empty', 'Plunge', 'Vape'])
    await press('Group by on-field DPS')
    expect(listed()).toEqual(['Plunge'])
    await press('Hu Tao')
    expect(listed()).toEqual(['Bloom', 'Vape', 'Plunge'])
    expect(database.displayTeam.get().closedGroups).toEqual(['none'])
  })

  it('shows what a search finds in them', async () => {
    const { database, listed, press, heading } = await setup()
    await press('Hu Tao')
    const search = async (value: string) =>
      act(async () => {
        fireEvent.change(screen.getByLabelText('Search teams'), {
          target: { value },
        })
      })
    await search('va')
    expect(listed()).toEqual(['Vape'])
    expect(heading('Hu Tao')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Hu Tao' })).toBeTruthy()
    await search('')
    expect(listed()).toEqual(['Plunge', 'Empty'])
    expect(database.displayTeam.get().closedGroups).toEqual(['HuTao'])
  })
})

describe('a team renamed on its card', () => {
  const setup = async () => {
    const page = await teamsPage({ Bloom: ['HuTao'], Vape: ['HuTao', 'Yelan'] })
    const pens = () => screen.getAllByRole('button', { name: 'Rename' })
    const rename = async (typed?: string) => {
      await act(async () => fireEvent.click(pens()[0]))
      const field = screen.getByLabelText<HTMLInputElement>('Team name')
      expect(document.activeElement).toBe(field)
      if (typed !== undefined)
        await act(async () => {
          fireEvent.change(field, { target: { value: typed } })
        })
      return field
    }
    const key = (field: HTMLElement, key: string) =>
      act(async () => {
        fireEvent.keyDown(field, { key })
      })
    return { ...page, pens, rename, key }
  }

  it('keeps what is typed on Enter and once the field is left', async () => {
    const { listed, pens, rename, key } = await setup()
    const field = await rename(' Zoom ')
    expect(field.value).toBe(' Zoom ')
    await key(field, 'Enter')
    expect(screen.queryByLabelText('Team name')).toBeNull()
    expect(listed()).toEqual(['Vape', 'Zoom'])
    expect(document.activeElement).toBe(pens()[1])
    const again = await rename('Aggravate')
    await act(async () => fireEvent.blur(again))
    expect(screen.queryByLabelText('Team name')).toBeNull()
    expect(listed()).toEqual(['Aggravate', 'Zoom'])
  })

  it('leaves the name on Escape, without one, and with the same one', async () => {
    const { database, listed, rename, key } = await setup()
    const [id] = database.teams.keys
    const { lastEdit } = database.teams.get(id)!
    await key(await rename('Other'), 'Escape')
    await key(await rename('  '), 'Enter')
    await key(await rename(), 'Enter')
    expect(screen.queryByLabelText('Team name')).toBeNull()
    expect(listed()).toEqual(['Bloom', 'Vape'])
    expect(database.teams.get(id)!.lastEdit).toBe(lastEdit)
  })
})

it('shows what each team costs while sorted by it', async () => {
  const { listed, sortBy } = await teamsPage({
    Free: ['Xingqiu'],
    Limited: ['HuTao', 'Yelan'],
  })
  expect(screen.queryByText(/^Cost/)).toBeNull()
  await sortBy('Team cost')
  expect(listed()).toEqual(['Limited', 'Free'])
  expect(screen.getAllByText(/^Cost/).map((cost) => cost.textContent)).toEqual([
    'Cost 2',
    'Cost 0',
  ])
})

describe('sorted by the DPS of the current builds', () => {
  const rotation = (key: string, rotationTime?: number) => ({
    teamOpt: {
      ...initTeamOpt(),
      rotationTime,
      attacks: {
        [key]: [{ path: ['skill', 'dmg'], hits: 1, hitMode: 'avgHit' }],
      },
    },
  })
  const chips = () =>
    [...document.querySelectorAll('[data-team-current-dps]')].map(
      (el) => el.textContent
    )
  const setup = async () => {
    const page = await teamsPage({
      Low: ['Xingqiu'],
      Mid: ['Bennett'],
      New: ['Xiao'],
      Strong: ['HuTao', 'Yelan'],
    })
    const { teams } = page.database
    const [low, mid, none, strong] = teams.keys
    act(() => {
      teams.set(low, rotation('Xingqiu', 20) as never)
      teams.set(mid, rotation('Bennett') as never)
      teams.set(strong, rotation('HuTao', 10) as never)
    })
    return { ...page, low, mid, none, strong }
  }

  it('works out what is missing, one team after the other, and orders the list once', async () => {
    const page = await setup()
    const totals = { [page.low]: 1_000_000, [page.mid]: 1_500_000 }
    const answers: (() => void)[] = []
    evaluated.mockImplementation(
      (_db, teamId) =>
        new Promise((resolve) => {
          answers.push(() =>
            resolve({ total: totals[teamId] ?? 2_250_000 } as never)
          )
        })
    )
    await page.sortBy('Current builds’ DPS')
    await waitFor(() => expect(answers).toHaveLength(1))
    expect(page.listed()).toEqual(['Low', 'Mid', 'New', 'Strong'])
    expect(chips()).toEqual([
      'Current …',
      'Current …',
      'No rotation',
      'Current …',
    ])
    await act(async () => answers[0]())
    await waitFor(() => expect(answers).toHaveLength(2))
    expect(page.listed()).toEqual(['Low', 'Mid', 'New', 'Strong'])
    expect(chips()[0]).toBe('Current 50K')
    await act(async () => answers[1]())
    await waitFor(() => expect(answers).toHaveLength(3))
    await act(async () => answers[2]())
    await waitFor(() =>
      expect(page.listed()).toEqual(['Strong', 'Mid', 'Low', 'New'])
    )
    // (no length set: 20 s, as Team optimize shows it)
    expect(chips()).toEqual([
      'Current 225K',
      'Current 75K',
      'Current 50K',
      'No rotation',
    ])
    // (all there: nothing is worked out again)
    await page.sortBy('Name')
    expect(chips()).toEqual([])
    await page.sortBy('Current builds’ DPS')
    expect(page.listed()).toEqual(['Strong', 'Mid', 'Low', 'New'])
    expect(answers).toHaveLength(3)
  })

  it('works out again only the teams whose builds changed since', async () => {
    const page = await setup()
    const { database } = page
    // (kept from the enemy's fight: counted again while the enemy has HP)
    const states = [
      { path: ['WolfsGravestone', 'WolfishTracker'], value: 'on' },
    ]
    act(() => database.teams.set(page.strong, { enemyHp: 1_000_000 }))
    evaluated.mockResolvedValue({ total: 1_000_000 } as never)
    await page.sortBy('Current builds’ DPS')
    await waitFor(() =>
      expect(chips()).toEqual([
        'Current 100K',
        'Current 50K',
        'Current 50K',
        'No rotation',
      ])
    )
    await page.sortBy('Name')
    const { teamOptResults } = database
    act(() => {
      for (const id of [page.low, page.strong])
        teamOptResults.setCurrent(id, {
          ...teamOptResults.getCurrent(id)!,
          states: states as never,
        })
      for (const key of ['HuTao', 'Xingqiu'] as const)
        database.chars.set(key, { constellation: 6 })
    })
    evaluated.mockClear()
    evaluated.mockResolvedValue({ total: 4_000_000 } as never)
    await page.sortBy('Current builds’ DPS')
    await waitFor(() =>
      expect(chips()).toEqual([
        'Current 400K',
        'Current 200K',
        'Current 50K',
        'No rotation',
      ])
    )
    expect(page.listed()).toEqual(['Strong', 'Low', 'Mid', 'New'])
    expect(evaluated.mock.calls.map(([, id]) => id)).toEqual([
      page.low,
      page.strong,
    ])
    const counted = evaluated.mock.calls.map(([, , , settings]) =>
      JSON.stringify(settings.attacks).includes('WolfishTracker')
    )
    expect(counted).toEqual([false, true])
  })

  it('goes on past a team that fails, and stops once another order is chosen', async () => {
    const page = await setup()
    evaluated.mockRejectedValueOnce(new Error('no worker'))
    evaluated.mockResolvedValueOnce({ total: 1_500_000 } as never)
    let cancelled: (() => boolean) | undefined
    evaluated.mockImplementationOnce((_db, _team, _gender, _settings, c) => {
      cancelled = c
      return new Promise(() => {})
    })
    await page.sortBy('Current builds’ DPS')
    await waitFor(() => expect(cancelled).toBeDefined())
    expect(cancelled!()).toBe(false)
    await page.sortBy('Name')
    expect(cancelled!()).toBe(true)
    const { teamOptResults } = page.database
    expect(teamOptResults.getCurrent(page.low)).toBeUndefined()
    expect(teamOptResults.getCurrent(page.mid)?.total).toBe(1_500_000)
    expect(teamOptResults.getCurrent(page.strong)).toBeUndefined()
  })
})

describe('a team’s members', () => {
  const member = (key: string) =>
    document.querySelector<HTMLElement>(`[data-member="${key}"]`)!
  const shown = () =>
    [...document.querySelectorAll<HTMLElement>('[data-member]')].map(
      (el) => el.dataset['member']
    )
  const setup = async () => {
    const page = await teamsPage({
      Vape: ['HuTao', 'Xingqiu', 'Yelan', 'Zhongli'],
    })
    const [teamId] = page.database.teams.keys
    const { teams, teamChars } = page.database
    return {
      ...page,
      teamId,
      saved: () =>
        teams
          .get(teamId)!
          .loadoutData.map(
            (datum) => datum && teamChars.get(datum.teamCharId)?.key
          ),
    }
  }

  it('are dragged into another order, and stay the same cards', async () => {
    // (jsdom lays nothing out, and has no pointer events)
    HTMLElement.prototype.setPointerCapture = () => {}
    vi.stubGlobal(
      'PointerEvent',
      class extends MouseEvent {
        pointerId = 1
        isPrimary = true
      }
    )
    const left = vi
      .spyOn(HTMLElement.prototype, 'offsetLeft', 'get')
      .mockImplementation(function (this: HTMLElement) {
        const place =
          this.style.order || shown().indexOf(this.dataset['member'])
        return Number(place) * 100
      })
    const { database, teamId, saved } = await setup()
    const { lastEdit } = database.teams.get(teamId)!
    const card = member('Zhongli')
    await act(async () => {
      fireEvent.pointerDown(card, { clientX: 310 })
      fireEvent.pointerMove(card, { clientX: 20, buttons: 1 })
    })
    expect(card.dataset['dragged']).toBe('')
    expect(saved()).toEqual(['HuTao', 'Xingqiu', 'Yelan', 'Zhongli'])
    await act(async () => {
      fireEvent.pointerUp(card, { clientX: 20 })
      fireEvent.click(card)
    })
    const order = ['Zhongli', 'HuTao', 'Xingqiu', 'Yelan']
    await waitFor(() => expect(shown()).toEqual(order), { timeout: 20_000 })
    expect(saved()).toEqual(order)
    expect(member('Zhongli')).toBe(card)
    expect(card.dataset['dragged']).toBeUndefined()
    expect(database.teams.get(teamId)!.lastEdit).toBe(lastEdit)
    expect(
      screen.getByText('Vape is now Zhongli, Hu Tao, Xingqiu, Yelan')
    ).toBeTruthy()
    left.mockRestore()
    vi.unstubAllGlobals()
  })

  it('are moved with Shift and the arrow keys, the focus going along', async () => {
    const { saved } = await setup()
    await act(async () => member('Yelan').focus())
    await act(async () => {
      fireEvent.keyDown(member('Yelan'), { key: 'ArrowLeft', shiftKey: true })
    })
    const order = ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli']
    await waitFor(() => expect(shown()).toEqual(order), { timeout: 20_000 })
    expect(saved()).toEqual(order)
    expect(document.activeElement).toBe(member('Yelan'))
  })
})
