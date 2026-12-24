// @vitest-environment jsdom
// juanlab: find the best teams, tests of the button in the tabs and of saving a row from the dialog
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { ThemeProvider } from '@mui/material'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import {
  TheButton as BestTeamsButton,
  button,
  database,
  findBestTeams,
  heldSearch,
  rows,
  search,
  teamId,
  theme,
} from './dialogTestKit'
import { libraryTeam } from './testTeams'

const { saveBestTeam } = vi.hoisted(() => ({ saveBestTeam: vi.fn() }))
vi.mock('./saveTeam', () => ({ saveBestTeam }))

beforeEach(() => {
  saveBestTeam.mockImplementation(async () =>
    database.teams.new({
      name: 'saved',
      loadoutData: libraryTeam.map((key) => ({
        teamCharId: database.teamChars.new(key),
      })),
    } as never)
  )
})

const Where = () => <output>{useLocation().pathname}</output>
const page = (props: { kqm?: boolean; disabled?: boolean } = {}) =>
  render(
    <MemoryRouter initialEntries={['/teams/open/kqm']}>
      <ThemeProvider theme={theme}>
        <DatabaseContext.Provider value={{ database } as never}>
          <BestTeamsButton teamId={teamId} kqm {...props} />
          <Where />
        </DatabaseContext.Provider>
      </ThemeProvider>
    </MemoryRouter>
  )
const openDialog = async () => {
  fireEvent.click(button('Find the best teams'))
  await screen.findByRole('dialog', {}, { timeout: 20_000 })
  await waitFor(() => expect(button('Search').disabled).toBe(false))
}
const first = () => within(rows()[0]!)
const save = () => first().getByRole('button', { name: 'Save as a new team' })
const openSaved = () =>
  first().findByRole('button', { name: 'Saved: open the team' })

it('opens the dialog, and nothing of it is there before', async () => {
  page()
  expect(screen.queryByRole('dialog')).toBeNull()
  await openDialog()
  fireEvent.click(button('Close'))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})

it('does not open while the tab is running', () => {
  page({ disabled: true })
  expect(button('Find the best teams').disabled).toBe(true)
})

it('saves a row for the tab it is on, says so and opens the team in Team optimize', async () => {
  page()
  await openDialog()
  await search()
  const control = save()
  fireEvent.click(control)
  fireEvent.click(control)
  expect(await openSaved()).toBe(control)
  expect(saveBestTeam).toHaveBeenCalledTimes(1)
  expect(saveBestTeam).toHaveBeenCalledWith(
    database,
    expect.objectContaining({ dps: 84200 }),
    expect.objectContaining({
      name: 'Hu Tao, Yelan, Xingqiu, Zhongli',
      openTeamId: teamId,
      kqm: true,
    })
  )
  expect(first().getByText('Saved as a new team')).toBeTruthy()
  const id = database.teams.keys.find((k) => k !== teamId)!
  fireEvent.click(control)
  expect(screen.getByText(`/teams/${id}/optimize`)).toBeTruthy()
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})

it('a saved row is still saved when the dialog opens again, until its team is removed', async () => {
  page({ kqm: false })
  await openDialog()
  await search()
  fireEvent.click(save())
  await openSaved()
  fireEvent.click(button('Close'))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  await openDialog()
  expect(await openSaved()).toBeTruthy()
  fireEvent.click(button('Close'))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  database.teams.remove(database.teams.keys.find((k) => k !== teamId)!)
  await openDialog()
  fireEvent.click(save())
  await openSaved()
  expect(saveBestTeam).toHaveBeenCalledTimes(2)
})

it('two rows saved together make two teams and leave the results current', async () => {
  page()
  await openDialog()
  await search()
  for (const item of rows().slice(0, 2))
    fireEvent.click(
      within(item).getByRole('button', { name: 'Save as a new team' })
    )
  await waitFor(() => expect(database.teams.keys).toHaveLength(3))
  fireEvent.click(button('Close'))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  await openDialog()
  expect(screen.queryByText('Recalculate')).toBeNull()
})

it('offers no save while the search runs', async () => {
  page()
  await openDialog()
  await search()
  heldSearch()
  fireEvent.click(button('Search'))
  await waitFor(() => expect(findBestTeams).toHaveBeenCalledTimes(2))
  expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull()
})
