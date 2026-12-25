import { teamBurstEvery } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { expect, it, vi } from 'vitest'
import { refreshAutomaticEnergy } from './automaticEnergy'
import { cadenceReplay, refreshSavedRotation } from './rotationReplay'
import { manualAttacksKey, writeStored } from './rotationStore'
import {
  type i18nStub,
  replayTeam,
  withMemoryLocalStorage,
} from './tests/replayTeam'

const MEMBERS: CharacterKey[] = ['Columbina', 'Linnea', 'Zibai', 'Illuga']
const TEXT =
  'Linnea E -> Columbina E Q? -> Illuga Q E -> Zibai E N1 Q N4 E N4 E N4 E'
const settings = {
  i18n: { t: (key: string) => key.split(':').at(-1) } as typeof i18nStub,
  gender: 'F' as const,
}

withMemoryLocalStorage()
vi.setConfig({ testTimeout: 60_000 })

function setup() {
  const team = replayTeam(MEMBERS, TEXT)
  const { database, teamId } = team
  database.weapons.ensureEquipments()
  team.apply()
  return {
    ...team,
    teamOpt: () => database.teams.get(teamId)!.teamOpt!,
    measure: (cancelled?: () => boolean) =>
      refreshAutomaticEnergy(database, teamId, settings, cancelled),
  }
}

it('measures how often Bursts are used, as Team optimize does on opening', async () => {
  const { database, teamId, teamOpt, measure } = setup()
  expect(teamOpt().energySource).toBeUndefined()
  const every = JSON.stringify(teamOpt().attacks)
  const edited = database.teams.get(teamId)!.lastEdit
  expect(await measure()).toBe(true)
  expect(teamOpt().energySource).toBe('calculator')
  expect(teamBurstEvery(teamOpt())?.Columbina).toBe(2)
  // (what a page saves by itself is no edit of the team)
  expect(database.teams.get(teamId)!.lastEdit).toBe(edited)
  expect(cadenceReplay(database, teamId)).toBe('replay')
  expect(await refreshSavedRotation(database, teamId, settings)).toBe(true)
  expect(JSON.stringify(teamOpt().attacks)).not.toBe(every)
  const saved = JSON.stringify(database.teams.get(teamId))
  expect(await measure()).toBe(false)
  expect(JSON.stringify(database.teams.get(teamId))).toBe(saved)
})

it('keeps a frequency set by hand', async () => {
  const { teamOpt, setTeamOpt, measure } = setup()
  await measure()
  setTeamOpt((o) => {
    const member = o.energyCalculator!.members.Columbina!
    member.burstEvery = 3
    member.edited = ['burstEvery']
  })
  await measure()
  expect(teamBurstEvery(teamOpt())?.Columbina).toBe(3)
})

it('leaves Manual ER, attacks entered by hand and a cancelled play alone', async () => {
  const { database, teamId, setTeamOpt, measure } = setup()
  const same = async (cancelled?: () => boolean) => {
    const saved = JSON.stringify(database.teams.get(teamId))
    expect(await measure(cancelled)).toBe(false)
    expect(JSON.stringify(database.teams.get(teamId))).toBe(saved)
  }
  await same(() => true)
  setTeamOpt((o) => {
    o.energySource = 'manual'
  })
  await same()
  setTeamOpt((o) => {
    delete o.energySource
  })
  writeStored(database, manualAttacksKey(teamId), '1')
  await same()
  expect(await refreshAutomaticEnergy(database, 'gone', settings)).toBe(false)
})

it('drops a measurement the team changed during', async () => {
  const { database, teamId, teamOpt } = setup()
  let asked = 0
  const change = () => {
    if (!asked++) database.chars.set('Columbina', { constellation: 6 })
    return false
  }
  expect(await refreshAutomaticEnergy(database, teamId, settings, change)).toBe(
    false
  )
  expect(teamOpt().energySource).toBeUndefined()
})
