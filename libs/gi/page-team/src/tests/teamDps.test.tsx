// @vitest-environment jsdom
/** "Team DPS" is the same figure on the Team page and on Team optimize: the gear the team has now */
import { previewEvaluation } from '@genshin-optimizer/engine/optimizers/team'
import { teamBurstEvery } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { act, cleanup, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { currentDpsKey } from '../TeamOptimize/currentDps'
import {
  replayTeam,
  withMemoryLocalStorage,
} from '../TeamOptimize/tests/replayTeam'
import { openTeam, standInForBrowser } from './openTeam'
import { teamWithRun } from './teamWithRun'

// (worked out in a worker, which jsdom does not have)
vi.mock('@genshin-optimizer/engine/optimizers/team', async (importOriginal) => {
  const real = await importOriginal<{
    previewEvaluation: typeof previewEvaluation
  }>()
  return { ...real, previewEvaluation: vi.fn(real.previewEvaluation) }
})

withMemoryLocalStorage()
vi.setConfig({ testTimeout: 150_000 })
beforeAll(standInForBrowser)
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const slow = { timeout: 60_000 }
const text = () => document.body.textContent ?? ''
const onTeamPage = () => /Team DPS(?:[\d,]+ found)?([\d,]+)/.exec(text())?.[1]
// (a rolling figure is there twice: once to keep its room)
const onTeamOptimize = () => /(\d[\d,]*?)\1?Team DPS/.exec(text())?.[1]

const MEMBERS: CharacterKey[] = ['Columbina', 'Linnea', 'Zibai', 'Illuga']
const ROTATION =
  'Linnea E -> Columbina E Q? -> Illuga Q E -> Zibai E N1 Q N4 E N4 E N4 E'

it('counts a Burst as often as Automatic ER finds it is ready, wherever the team is opened', async () => {
  vi.stubGlobal('Worker', undefined)
  const settled = async (path: string, shown: () => string | undefined) => {
    const team = replayTeam(MEMBERS, ROTATION)
    const { database, teamId } = team
    database.weapons.ensureEquipments()
    team.apply()
    const everyTime = database.teams.get(teamId)!.teamOpt!.attacks
    const { unmount } = await openTeam({ database, teamId }, path)
    const teamOpt = () => database.teams.get(teamId)!.teamOpt!
    await waitFor(() => {
      expect(teamBurstEvery(teamOpt())?.Columbina).toBe(2)
      expect(teamOpt().attacks).not.toEqual(everyTime)
    }, slow)
    await waitFor(() => {
      const { key, total, rotationTime } =
        database.teamOptResults.getCurrent(teamId)!
      // (not the one from before the rotation was played again)
      expect(key).toBe(currentDpsKey(database, teamId))
      expect(shown()).toBe(
        Math.round(total / rotationTime!).toLocaleString('en-US')
      )
    }, slow)
    const figure = shown()
    unmount()
    return figure
  }
  const there = await settled('optimize', onTeamOptimize)
  expect(there).toMatch(/^[1-9]/)
  expect(await settled('', onTeamPage)).toBe(there)
})

it('is not said of gear that was found and is not worn', async () => {
  const evaluation = (total: number) => ({
    total,
    members: {},
    attacks: {},
    unmet: {},
  })
  const evaluated = vi.mocked(previewEvaluation)
  evaluated.mockResolvedValue(evaluation(2_000_000) as never)
  const { database, teamId, weapon, flower } = teamWithRun({
    attacks: {
      HuTao: [{ path: ['burst', 'dmg'], hits: 1, hitMode: 'avgHit' }],
    },
  })
  const run = database.teamOptResults.getRun(teamId)!
  database.teamOptResults.setRun(teamId, {
    ...run,
    result: {
      ...(run.result as object),
      rounds: 1,
      optimized: ['HuTao', 'Bennett'],
      before: evaluation(2_000_000),
      after: evaluation(2_400_000),
    },
  } as never)
  const team = await openTeam({ database, teamId })
  await waitFor(() => expect(onTeamPage()).toBe('100,000'), slow)
  expect(text()).toContain('120,000 found')
  team.unmount()
  await openTeam({ database, teamId }, 'optimize')
  await waitFor(() => expect(onTeamOptimize()).toBe('100,000'), slow)
  expect(text()).toMatch(/120,000DPS found/)
  // (worn, it is the team's own)
  evaluated.mockResolvedValue(evaluation(2_400_000) as never)
  act(() => {
    database.weapons.set(weapon, { location: 'HuTao' })
    database.arts.set(flower, { location: 'HuTao' })
  })
  await waitFor(() => expect(onTeamOptimize()).toBe('120,000'), slow)
  // (nor in its result's card)
  await waitFor(() => expect(text()).not.toContain('DPS found'), slow)
})
