// @vitest-environment jsdom
// juanlab: find the best teams, tests of the results kept when the dialog closes (the search itself is mocked)
import {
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
  outcome,
  rows,
  search,
  teamId,
} from './dialogTestKit'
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
})
