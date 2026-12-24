// @vitest-environment jsdom
import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { InApp, standInForBrowser } from '../tests/openTeam'
import { KqmSettings } from './KqmMode'
import * as kqmEnergy from './kqmEnergy'
import { kqmRotationId, setWrittenRotation } from './rotationStore'
import { replayTeam } from './tests/replayTeam'
import { kqmRotationSetUp, useTeamOpt } from './useTeamOpt'

type Job = ReturnType<typeof kqmEnergy.kqmRotationEnergyInBackground>
type Worked = Awaited<Job['result']>

beforeAll(standInForBrowser)
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const keys: CharacterKey[] = ['Columbina', 'Linnea', 'Zibai', 'Illuga']
const text = 'Linnea E -> Columbina E Q -> Illuga Q E -> Zibai E N1 Q N4'

const worked = {
  energy: { members: { Columbina: { burstEvery: 1 } } },
} as unknown as Worked

/** KQM's setup for a team with a written rotation, whose ER is worked out when told (`finish`) */
function openSetup(energySource?: 'calculator') {
  const { members, teamId, database, setTeamOpt } = replayTeam(keys, text)
  setTeamOpt(kqmRotationSetUp)
  setTeamOpt((o) => {
    delete o.kqm!.energySource
    if (!energySource) return
    o.kqm!.energySource = energySource
    o.kqm!.energyCalculator = defaultEnergyCalculator(keys)
  })
  setWrittenRotation(database, kqmRotationId(teamId), { text })
  const finish: ((worked: Worked) => void)[] = []
  vi.spyOn(kqmEnergy, 'kqmRotationEnergyInBackground').mockImplementation(
    () =>
      ({
        cancel: () => {},
        result: new Promise<Worked>((resolve) => finish.push(resolve)),
      }) as Job
  )
  const atStart: TeamOpt['kqm'][] = []
  const onStart = vi.fn(
    (_: TeamOpt) =>
      void atStart.push(
        structuredClone(database.teams.get(teamId)!.teamOpt!.kqm)
      )
  )
  function Panel() {
    const [teamOpt, saveTeamOpt] = useTeamOpt(teamId)
    return (
      <KqmSettings
        canRun
        onStart={onStart}
        teamId={teamId}
        members={members}
        teamData={undefined}
        teamOpt={teamOpt}
        setTeamOpt={saveTeamOpt}
      />
    )
  }
  render(
    <InApp database={database}>
      <Panel />
    </InApp>
  )
  const run = () =>
    screen.getByRole('button', {
      name: 'Generate builds',
      hidden: true,
    }) as HTMLButtonElement
  return { database, teamId, finish, onStart, atStart, run }
}

it('Run pressed right after a lock change waits for the ER it asks for, and starts once', async () => {
  const { database, teamId, finish, onStart, atStart, run } =
    openSetup('calculator')
  await waitFor(() => expect(finish).toHaveLength(1))
  await act(async () => finish[0]!(worked))
  await waitFor(() => expect(run().disabled).toBe(false))

  fireEvent.click(screen.getAllByRole('button', { name: / locks: / })[0]!)
  const menu = await screen.findByRole('dialog')
  fireEvent.click(within(menu).getAllByRole('option')[1]!)
  // (both before the page is drawn again with the lock)
  act(() => {
    within(menu).getByRole('button', { name: 'Done' }).click()
    expect(run().disabled).toBe(false)
    run().click()
  })
  await waitFor(() => expect(finish).toHaveLength(2))
  expect(onStart).not.toHaveBeenCalled()
  expect(run().disabled).toBe(true)

  await act(async () => finish[1]!(worked))
  await waitFor(() => expect(onStart).toHaveBeenCalledTimes(1))
  expect(atStart[0]?.lockedWeapons).toBeTruthy()
  expect(database.teams.get(teamId)!.teamOpt!.kqm).toEqual(atStart[0])
}, 60_000)

it('a team that has not set its ER yet can run once its rotation’s is worked out', async () => {
  const { finish, onStart, atStart, run } = openSetup()
  await waitFor(() => expect(finish).toHaveLength(1))
  expect(run().disabled).toBe(true)
  await act(async () => finish[0]!(worked))
  await waitFor(() => expect(run().disabled).toBe(false))
  fireEvent.click(run())
  expect(onStart).toHaveBeenCalledTimes(1)
  expect(atStart[0]).toMatchObject({ energySource: 'calculator' })
  expect(atStart[0]?.energyRecharge).toBeTruthy()
}, 60_000)
