import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  type CharacterKey,
  charKeyToLocCharKey,
  type WeaponKey,
} from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { customStringRead, equal } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import type { TeamDataOverrides } from '../../data'
import { rotationCalculation } from '../../rotationCalculation'

/** The team at level 90, talents 9, as given: its calculation in a rotation's buff context */
function team(
  members: [CharacterKey, WeaponKey, number][],
  overrides?: TeamDataOverrides
) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const [key, weapon, constellation] of members) {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation,
    })
    database.weapons.new({
      key: weapon,
      level: 90,
      ascension: 6,
      refinement: 1,
      location: charKeyToLocCharKey(key),
      lock: false,
    })
  }
  const teamId = database.teams.new({
    loadoutData: members.map(([k]) => ({
      teamCharId: database.teamChars.new(k),
    })) as LoadoutDatum[],
  })
  return rotationCalculation(database, teamId, 'F', overrides)
}

it('reuses a stat across unrelated switches and learns the inputs of a newly opened branch', () => {
  const gate = customStringRead(['conditional', 'Gate', 'open'])
  const buff = customStringRead(['conditional', 'Buff', 'heal'])
  const heal = equal(gate, 'on', equal(buff, 'on', 42))
  const calculate = team([['Qiqi', 'HarbingerOfDawn', 0]], {
    arts: { Qiqi: { display: { test: { heal } } } },
  })
  const state = (sheet: string, name: string, value = 'on') => ({
    owner: 'Qiqi' as const,
    path: [sheet, name],
    value,
  })
  const value = (...states: ReturnType<typeof state>[]) =>
    calculate('Qiqi', ['display', 'test', 'heal'], states, 'Qiqi')
  const open = state('Gate', 'open')
  const on = state('Buff', 'heal')
  expect(value()).toBe(0)
  const kept = calculate.kept()
  expect(value(on)).toBe(0)
  expect(calculate.kept()).toBe(kept)
  expect(value(open)).toBe(0)
  expect(value(open, on)).toBe(42)
  expect(value(open, on, state('Buff', 'heal', ''))).toBe(0)
  expect(value(open, on)).toBe(42)
  expect(value(on)).toBe(0)
})

describe('Qiqi A1 as the rotation gives it', () => {
  const calculate = team([
    ['Qiqi', 'HarbingerOfDawn', 0],
    ['HuTao', 'DragonsBane', 0],
  ])
  const incHeal = (
    member: CharacterKey,
    onField: CharacterKey,
    path?: string
  ) =>
    calculate(
      member,
      ['total', 'incHeal_'],
      path ? [{ owner: 'Qiqi', path: ['Qiqi', path], value: 'on' }] : [],
      onField
    )

  it('reaches the member that triggered the reaction, on or off the field', () => {
    expect(incHeal('HuTao', 'Qiqi', 'a1Recipient')).toBeCloseTo(0.2, 9)
    expect(incHeal('HuTao', 'HuTao', 'a1Recipient')).toBeCloseTo(0.2, 9)
    expect(incHeal('HuTao', 'Qiqi')).toBe(0)
  })

  it('keeps the sheet’s switch for the active member only', () => {
    expect(incHeal('HuTao', 'HuTao', 'QiqiA1')).toBeCloseTo(0.2, 9)
    expect(incHeal('HuTao', 'Qiqi', 'QiqiA1')).toBe(0)
  })

  it('accounts for the team shadowing a different switch on the same sheet', () => {
    const recipient = {
      owner: 'Qiqi' as const,
      path: ['Qiqi', 'a1Recipient'],
      value: 'on',
    }
    const shadow = {
      owner: 'team' as const,
      path: ['Qiqi', 'other'],
      value: 'on',
    }
    const path = ['total', 'incHeal_']
    expect(calculate('HuTao', path, [recipient], 'Qiqi')).toBe(0.2)
    expect(calculate('HuTao', path, [recipient, shadow], 'Qiqi')).toBe(0)
    expect(calculate('HuTao', path, [recipient], 'Qiqi')).toBe(0.2)
  })
})

describe('Kokomi C2 heals for a member at 50% HP or less', () => {
  const calculate = team([
    ['SangonomiyaKokomi', 'EverlastingMoonglow', 2],
    ['HuTao', 'DragonsBane', 0],
  ])
  const value = (path: string, c2?: string) =>
    calculate(
      'SangonomiyaKokomi',
      ['display', ...path.split('.')],
      c2 === undefined
        ? []
        : [
            {
              owner: 'SangonomiyaKokomi',
              path: ['SangonomiyaKokomi', 'c2'],
              value: c2,
            },
          ],
      'SangonomiyaKokomi'
    )!

  it('are her heals with C2’s bonus whatever the switch says (the rotation turns it off)', () => {
    for (const talent of ['skill', 'burst']) {
      const low = value(`constellation2.${talent}Heal`, '')
      expect(low).toBeCloseTo(value(`${talent}.heal`, 'on'), 6)
      expect(low).toBeGreaterThan(value(`${talent}.heal`, '') + 1)
    }
  })
})
