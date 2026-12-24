// @vitest-environment jsdom
/** The Teams list in the player's own order, in groups and by cost */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import PageTeams from '@genshin-optimizer/gi/page-teams'
import {
  act,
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

withMemoryLocalStorage()
vi.setConfig({ testTimeout: 60_000 })
beforeAll(standInForBrowser)
beforeEach(() => {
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
