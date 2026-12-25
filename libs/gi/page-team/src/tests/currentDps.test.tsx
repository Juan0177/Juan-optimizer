// @vitest-environment jsdom
/** A team's DPS with its current builds, kept for the Teams page whenever the team is open */
import { previewEvaluation } from '@genshin-optimizer/engine/optimizers/team'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { act, cleanup, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { currentDpsKey } from '../TeamOptimize/currentDps'
import { withMemoryLocalStorage } from '../TeamOptimize/tests/replayTeam'
import { openTeam, standInForBrowser } from './openTeam'
import { testTeam } from './testTeam'

// (worked out in a worker, which jsdom does not have)
vi.mock(
  '@genshin-optimizer/engine/optimizers/team',
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    previewEvaluation: vi.fn(),
  })
)
const evaluated = vi.mocked(previewEvaluation)
const evaluation = (total: number) =>
  ({ total, members: {}, attacks: {}, unmet: {} }) as never

withMemoryLocalStorage()
vi.setConfig({ testTimeout: 150_000 })
beforeAll(standInForBrowser)
afterEach(cleanup)

it.each([
  '',
  'optimize',
])('is saved from /%s, follows the gear, and goes with the rotation', async (path) => {
  evaluated.mockResolvedValue(evaluation(2_000_000))
  const { database, teamId } = testTeam(
    [
      { key: 'HuTao', weapon: 'DragonsBane', set: 'CrimsonWitchOfFlames' },
      { key: 'Bennett', weapon: 'FavoniusSword' },
    ],
    {
      teamOpt: {
        ...initTeamOpt(),
        rotationTime: 20,
        attacks: {
          HuTao: [{ path: ['burst', 'dmg'], hits: 1, hitMode: 'avgHit' }],
        },
      },
    }
  )
  const current = () => database.teamOptResults.getCurrent(teamId)
  const settles = (check: () => void) => waitFor(check, { timeout: 40_000 })
  expect(current()).toBeUndefined()
  await openTeam({ database, teamId }, path)
  await settles(() =>
    expect(current()).toEqual({
      total: 2_000_000,
      rotationTime: 20,
      members: ['HuTao', 'Bennett'],
      key: currentDpsKey(database, teamId),
    })
  )
  evaluated.mockResolvedValue(evaluation(1_000_000))
  const [worn] = database.weapons.entries.find(
    ([, weapon]) => weapon.location === 'HuTao'
  )!
  act(() => {
    database.weapons.set(worn, { level: 1, ascension: 0 })
  })
  await settles(() => expect(current()?.total).toBe(1_000_000))
  evaluated.mockResolvedValue(undefined)
  act(() => {
    database.weapons.set(worn, { level: 90, ascension: 6 })
  })
  await settles(() => expect(current()).toBeUndefined())
  // (one that fails leaves what was saved)
  evaluated.mockResolvedValue(evaluation(3_000_000))
  act(() => {
    database.weapons.set(worn, { level: 80, ascension: 6 })
  })
  await settles(() => expect(current()?.total).toBe(3_000_000))
  evaluated.mockRejectedValue(new Error('no worker'))
  const calls = evaluated.mock.calls.length
  act(() => {
    database.weapons.set(worn, { level: 70, ascension: 5 })
  })
  await settles(() =>
    expect(evaluated.mock.calls.length).toBeGreaterThan(calls)
  )
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
  expect(current()?.total).toBe(3_000_000)
})
