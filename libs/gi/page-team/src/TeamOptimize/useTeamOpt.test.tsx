import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { InApp, standInForBrowser } from '../tests/openTeam'
import { useTeamOpt } from './useTeamOpt'

vi.mock('@genshin-optimizer/gi/char-cards', () => ({ splash: () => '' }))

it('counts a team as edited by the player’s changes, not by the page’s own', () => {
  standInForBrowser()
  const database = new ArtCharDatabase(1, new SandboxStorage())
  const teamId = database.teams.new({ name: 'Team', lastEdit: 1 })
  const edited = () => database.teams.get(teamId)?.lastEdit
  const { result } = renderHook(() => useTeamOpt(teamId), {
    wrapper: ({ children }) => <InApp database={database}>{children}</InApp>,
  })
  const setTime = (seconds: number, byItself?: boolean) =>
    act(() =>
      result.current[1]((o) => {
        o.rotationTime = seconds
      }, byItself)
    )
  setTime(25, true)
  expect(result.current[0].rotationTime).toBe(25)
  expect(edited()).toBe(1)
  setTime(26)
  expect(result.current[0].rotationTime).toBe(26)
  expect(edited()).toBeGreaterThan(1)
})

it('reads the team’s own artifacts at their levels: counting them as leveled is for a run', () => {
  standInForBrowser()
  const database = new ArtCharDatabase(1, new SandboxStorage())
  const teamId = database.teams.new({ name: 'Team' })
  const { result } = renderHook(() => useTeamOpt(teamId), {
    wrapper: ({ children }) => <InApp database={database}>{children}</InApp>,
  })
  act(() =>
    result.current[1]((o) => {
      o.assumeMaxMain = true
    })
  )
  const [own, , run] = result.current
  expect(own).toEqual({ ...run, assumeMaxMain: false })
  expect(run.assumeMaxMain).toBe(true)
  expect(database.teams.get(teamId)?.teamOpt?.assumeMaxMain).toBe(true)
})
