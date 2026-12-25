import { evaluateTeamRotation } from '@genshin-optimizer/engine/optimizers/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { expect, it, vi } from 'vitest'
import { currentDamage, currentDpsKey } from './currentDps'
import { refreshSavedRotation } from './rotationReplay'
import { draftKey, readStored, writeStored } from './rotationStore'
import {
  i18nStub,
  replayTeam,
  withMemoryLocalStorage,
} from './tests/replayTeam'

const MEMBERS: CharacterKey[] = ['Bennett', 'Sucrose']
const TEXT = 'Bennett Q E N1 W15 -> Sucrose E N2 -> Bennett'
const settings = { i18n: i18nStub, gender: 'F' as const }

withMemoryLocalStorage()
vi.setConfig({ testTimeout: 60_000 })

const setup = () => {
  const team = replayTeam(MEMBERS, TEXT)
  const { database, teamId } = team
  // (as a loaded database is: nobody without a weapon)
  database.weapons.ensureEquipments()
  team.apply()
  const opened = () => {
    const { attacks, rotationTime } = database.teams.get(teamId)!.teamOpt!
    const evaluation = evaluateTeamRotation(database, teamId, 'F', {
      arts: {},
      attacks,
    })
    return { total: evaluation!.total, rotationTime }
  }
  return { ...team, opened }
}

it('is what opening the team finds, its rotation played again for changed members', async () => {
  const { database, teamId, opened } = setup()
  const before = opened()
  expect(await currentDamage(database, teamId, settings)).toEqual(before)
  const saved = JSON.stringify(database.teams.get(teamId))
  // (C1 to C6: Bennett's hits and buffs change in the attacks themselves)
  for (const key of MEMBERS) database.chars.set(key, { constellation: 6 })
  const team = JSON.stringify(database.teams.get(teamId))
  writeStored(database, draftKey(teamId), 'Bennett E')
  const found = await currentDamage(database, teamId, settings)
  expect(found!.total).not.toBeCloseTo(before.total, 0)
  // (worked out on a copy: the player's team, and what they are typing, stay)
  expect(JSON.stringify(database.teams.get(teamId))).toBe(team)
  expect(team).toBe(saved)
  expect(readStored(database, draftKey(teamId))).toBe('Bennett E')
  expect(await refreshSavedRotation(database, teamId, settings)).toBe(true)
  expect(found).toEqual(opened())
})

it('stops when cancelled, and finds nothing for a team without a rotation', async () => {
  const { database, teamId, setTeamOpt } = setup()
  expect(
    await currentDamage(database, teamId, settings, () => true)
  ).toBeUndefined()
  setTeamOpt((o) => {
    o.attacks = {}
  })
  expect(await currentDamage(database, teamId, settings)).toBeUndefined()
  expect(await currentDamage(database, 'gone', settings)).toBeUndefined()
})

it('has a key that changes with what the damage reads, not with results or other teams', () => {
  const { database, teamId } = setup()
  const key = currentDpsKey(database, teamId)
  database.teamOptResults.setCurrent(teamId, { total: 1, members: [] })
  database.teams.new({ name: 'another' })
  database.displayTeam.set({ sortType: 'name' })
  expect(currentDpsKey(database, teamId)).toBe(key)
  database.chars.set('Bennett', { level: 80, ascension: 6 })
  const lower = currentDpsKey(database, teamId)
  expect(lower).not.toBe(key)
  const { equippedWeapon } = database.chars.get('Bennett')!
  database.weapons.set(equippedWeapon, { refinement: 5 })
  expect(currentDpsKey(database, teamId)).not.toBe(lower)
})
