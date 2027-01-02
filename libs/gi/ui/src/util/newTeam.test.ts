// @vitest-environment jsdom
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { expect, it } from 'vitest'
import { newTeamOf, newTeamSlots } from './newTeam'

const roster = (database: ArtCharDatabase, teamId: string) =>
  database.teams
    .get(teamId)!
    .loadoutData.map(
      (datum) => datum && database.teamChars.get(datum.teamCharId)!.key
    )

it('has the places its address asks for, and only characters there are', () => {
  for (const [asked, slots] of [
    [undefined, ['', '', '', '']],
    ['', ['', '', '', '']],
    ['HuTao', ['HuTao', '', '', '']],
    [',Bennett', ['', 'Bennett', '', '']],
    ['HuTao,Nobody,HuTao,Bennett,Xingqiu', ['HuTao', '', '', 'Bennett']],
  ] as const)
    expect(newTeamSlots(asked)).toEqual(slots)
})

it('makes a team of the characters picked, in their order', () => {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  const teamId = newTeamOf(database, ['HuTao', 'Xingqiu'])
  expect(database.teams.keys).toEqual([teamId])
  expect(roster(database, teamId)).toEqual([
    'HuTao',
    'Xingqiu',
    undefined,
    undefined,
  ])
  // (new to the player's characters too, with a weapon in hand)
  expect(
    database.weapons.get(database.chars.get('HuTao')!.equippedWeapon)
  ).toBeTruthy()
})

it('uses the loadout a character has already', () => {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  const first = newTeamOf(database, ['HuTao'])
  const second = newTeamOf(database, ['Bennett', 'HuTao'])
  expect(database.teamChars.keys).toHaveLength(2)
  expect(database.teams.get(second)!.loadoutData[1]!.teamCharId).toBe(
    database.teams.get(first)!.loadoutData[0]!.teamCharId
  )
})
