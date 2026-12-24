// @vitest-environment jsdom
/** From the Teams list to a new team's page */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import PageTeams from '@genshin-optimizer/gi/page-teams'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { withMemoryLocalStorage } from '../TeamOptimize/tests/replayTeam'
import { InApp, standInForBrowser } from './openTeam'

withMemoryLocalStorage()
vi.setConfig({ testTimeout: 60_000 })
beforeAll(standInForBrowser)
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

function Address() {
  return <output>{useLocation().pathname}</output>
}
async function teamsPage() {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  render(
    <InApp database={database}>
      <MemoryRouter initialEntries={['/teams']}>
        <Address />
        <Routes>
          <Route path="/teams" element={<PageTeams />} />
        </Routes>
      </MemoryRouter>
    </InApp>
  )
  const press = (name: string | RegExp) =>
    act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name })[0])
    })
  await press(/Create team/i)
  const pick = (name: string) => {
    const search = screen.getByRole('textbox', { name: /Search by name/ })
    fireEvent.change(search, { target: { value: name } })
    fireEvent.keyDown(search, { key: 'Enter' })
  }
  return { database, press, pick }
}
const address = () => document.querySelector('output')!.textContent

it('makes no team when the picker is closed', async () => {
  const { database, press, pick } = await teamsPage()
  pick('Hu Tao')
  await press('Close')
  expect(database.teams.keys).toEqual([])
  expect(database.chars.keys).toEqual([])
  expect(address()).toBe('/teams')
})

it('makes the team with Done, and opens its page', async () => {
  const { database, press, pick } = await teamsPage()
  pick('Hu Tao')
  pick('Xingqiu')
  await press(/^Done/)
  const [teamId, ...more] = database.teams.keys
  expect(more).toEqual([])
  expect(
    teamOptMembers(database, teamId).map(({ characterKey }) => characterKey)
  ).toEqual(['HuTao', 'Xingqiu'])
  expect(address()).toBe(`/teams/${teamId}`)
})
